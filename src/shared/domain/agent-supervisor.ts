// src/shared/domain/agent-supervisor.ts
//
// Superviseur gratuit : du code, pas un modèle. Il note chaque commande du
// dictionnaire. Sûr de tout : on exécute sans IA. Sinon le modèle ne voit que les
// commandes probables, ce qui garde un petit modèle dans les clous.

import type { AgentCommand } from "./agent";
import { COMMAND_TYPES, type AgentCommandType } from "./agent-commands";
import { extractPlaces } from "./map";

export type Scored = { type: AgentCommandType; confidence: number; command?: AgentCommand };

/** À partir de ce score, la commande part sans demander au modèle. */
export const AUTO_CONFIDENCE = 80;
const MAX_CANDIDATES = 5;

/** « … à Lyon et crée les prospects » : la suite n’est pas un second lieu. */
const NEXT_ACTION =
  /\s*(?:,|\bet\b|\bpuis\b)\s+(?=(?:les\s+)?(?:ajoute|enregistre|cr[eé]|importe|garde|enrichi|compl[eè]te|montre|exporte|mets|range|ouvre|affiche))/i;

/** Nom donné après « liste » : « la liste Lyon », « la liste « Clients » ». */
function listName(text: string): string | undefined {
  const match =
    /\bliste\s+(?:nomm[ée]e\s+|appel[ée]e\s+)?[«"]?\s*(.+?)\s*(?:[»"]|,|\s+(?:puis|et|en|dans|au|vers)\b|$)/i.exec(
      text,
    );
  const name = match?.[1]?.trim();
  return name && name.length <= 80 ? name : undefined;
}

type Scorer = (text: string, raw: string, list: string | undefined) => Scored | null;

const sure = (command: AgentCommand, confidence = 90): Scored => ({
  type: command.type,
  confidence,
  command,
});
const maybe = (type: AgentCommandType, confidence: number): Scored => ({ type, confidence });

const MAIL = /\b(e-?mails?|mails?|messages?|bo[iî]te)\b/;
/** « crée une liste » crée une liste, pas des prospects. */
const CREATE = /\bcr[eé]{1,2}e(?!\s+(?:une|la|ma|cette)\s+liste)/;
const ADDS = /\b(ajoute|enregistre|cr[eé]{1,2}e|importe|garde|int[eè]gre)/;
const PUT_IN_LIST = /\b(mets?|range|ajoute|envoie|place|regroupe)\b/;
const DRAFT =
  /\b(r[eé]dige|[eé]cris|relance|pr[eé]pare (?:un|une) (?:e-?mail|mail|message|relance))/;

const SCORERS: Record<AgentCommandType, Scorer> = {
  search: (text, raw) => {
    if (MAIL.test(text)) return null;
    // « dans la liste Lyon » désigne une liste, pas un lieu.
    const places = raw
      .replace(/\s+(?:dans|sur|en)\s+(?:le\s+|un\s+)?(?:tableur|tableau)\b/i, "")
      .replace(/\s+(?:à|dans|vers|sur)\s+(?:la|une|ma|cette)\s+liste\b.*$/i, "");
    if (extractPlaces(places).length > 0) {
      return sure({ type: "search", query: raw.split(NEXT_ACTION)[0]!.slice(0, 300) }, 85);
    }
    return /\b(trouve|cherche|recherche|prospecte)\b/.test(text) ? maybe("search", 50) : null;
  },
  save_companies: (text) =>
    ADDS.test(text) && /\bentreprises?\b/.test(text) && !/\bliste\b/.test(text)
      ? sure({ type: "save_companies" }, 85)
      : null,
  create_prospects: (text) => {
    const create = CREATE.test(text) || (ADDS.test(text) && !/\bliste\b/.test(text));
    return create && /\b(prospects?|contacts?|dirigeants?|fiches?)\b/.test(text)
      ? sure({ type: "create_prospects" }, 85)
      : null;
  },
  enrich: (text) =>
    /enrichi|compl[eè]te|siren|registre/.test(text) ? sure({ type: "enrich" }, 85) : null,
  mail_search: (text) => {
    if (!MAIL.test(text) || DRAFT.test(text)) return null;
    const from = /\b(?:de|from)\s+([\w.@-]{3,})/.exec(text)?.[1];
    const query = /non lus?/.test(text) ? "is:unread" : from ? `from:${from}` : "";
    return sure({ type: "mail_search", query }, 85);
  },
  // Le texte d'un e-mail ne s'invente pas par mots-clés : toujours le modèle.
  mail_draft: (text) => (DRAFT.test(text) ? maybe("mail_draft", 60) : null),
  open_map: (text) => (/\bcartes?\b/.test(text) ? sure({ type: "open_map" }) : null),
  open_sheet: (text, _raw, list) =>
    /\btableur|\ben tableau\b/.test(text)
      ? sure(list ? { type: "open_sheet", list } : { type: "open_sheet" })
      : null,
  to_list: (text, _raw, list) => {
    if (!/\bliste\b/.test(text) || !PUT_IN_LIST.test(text)) return null;
    // Une liste range des prospects : « les entreprises » demande l'avis du modèle.
    const companies = /\bentreprises?\b/.test(text) && !/\bprospects?\b/.test(text);
    return list && !companies ? sure({ type: "to_list", name: list }) : maybe("to_list", 60);
  },
  export_csv: (text, _raw, list) =>
    /\b(csv|export(?:e|er|ez)?)\b/.test(text)
      ? sure(list ? { type: "export_csv", list } : { type: "export_csv" })
      : null,
};

/** Note chaque commande ; les commandes à 0 sont absentes. Ordre : du plus sûr au moins sûr. */
export function supervise(instruction: string): Scored[] {
  const text = instruction.toLowerCase();
  const list = listName(instruction);
  return COMMAND_TYPES.flatMap((type) => SCORERS[type](text, instruction, list) ?? []).sort(
    (a, b) => b.confidence - a.confidence,
  );
}

/** Plan sans modèle : seulement si chaque commande notée est sûre et complète. Ordre du dictionnaire. */
export function autoPlan(scored: Scored[]): AgentCommand[] | null {
  if (!scored.length || scored.some((s) => s.confidence < AUTO_CONFIDENCE || !s.command)) {
    return null;
  }
  return COMMAND_TYPES.flatMap((t) => scored.find((s) => s.type === t)?.command ?? []);
}

/** Les commandes décrites au modèle. */
export const candidates = (scored: Scored[]): AgentCommandType[] =>
  scored.slice(0, MAX_CANDIDATES).map((s) => s.type);

/** Sans IA : les commandes sûres, même si une autre partie de la demande reste floue. */
export const ruleBasedCommands = (instruction: string): AgentCommand[] =>
  COMMAND_TYPES.flatMap((t) => {
    const s = supervise(instruction).find((x) => x.type === t);
    return s?.command && s.confidence >= AUTO_CONFIDENCE ? [s.command] : [];
  });

/**
 * Un tour de l'agent : le superviseur d'abord ; s'il n'est pas sûr, le modèle
 * (réel ou faux en test) avec les seules commandes candidates.
 */
export async function planTurn<P extends { reply: string; commands: AgentCommand[] }>(
  instruction: string,
  askModel: (allowed: AgentCommandType[] | null) => Promise<P>,
  /** Réponse à une question de l'agent : le modèle a le fil, pas le superviseur. */
  { followUp = false }: { followUp?: boolean } = {},
): Promise<
  | ({ source: "supervisor" } & { reply: string; commands: AgentCommand[] })
  | ({ source: "model" } & P)
> {
  const scored = supervise(instruction);
  const commands = followUp ? null : autoPlan(scored);
  if (commands) return { source: "supervisor", reply: "", commands };
  // Rien de reconnu (« fais-le alors ») ou réponse à une question : le modèle a le fil, toutes les commandes.
  const allowed = followUp || !scored.length ? null : candidates(scored);
  return { source: "model", ...(await askModel(allowed)) };
}
