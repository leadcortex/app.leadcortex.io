// src/shared/domain/agent-commands.ts
//
// Dictionnaire des commandes de l'agent : une seule source pour le serveur (schéma,
// consignes du modèle) et le navigateur (exécution, superviseur).

import { z } from "zod";

const ListName = z.string().trim().min(1).max(80);

export const COMMAND_SCHEMAS = {
  search: z.object({ type: z.literal("search"), query: z.string().trim().min(3).max(300) }),
  save_companies: z.object({ type: z.literal("save_companies") }),
  create_prospects: z.object({ type: z.literal("create_prospects") }),
  enrich: z.object({ type: z.literal("enrich") }),
  mail_search: z.object({ type: z.literal("mail_search"), query: z.string().trim().max(300) }),
  // Prépare un message dans l'éditeur : l'envoi reste un clic de l'utilisateur.
  mail_draft: z.object({
    type: z.literal("mail_draft"),
    to: z.string().max(300).catch(""),
    subject: z.string().max(300),
    body: z.string().max(8_000),
  }),
  open_map: z.object({ type: z.literal("open_map") }),
  open_sheet: z.object({ type: z.literal("open_sheet"), list: ListName.optional() }),
  to_list: z.object({ type: z.literal("to_list"), name: ListName }),
  export_csv: z.object({ type: z.literal("export_csv"), list: ListName.optional() }),
};

export type AgentCommandType = keyof typeof COMMAND_SCHEMAS;
export const COMMAND_TYPES = Object.keys(COMMAND_SCHEMAS) as AgentCommandType[];

/** Une ligne par commande pour le modèle : exemple JSON puis effet. */
const SUMMARIES: Record<AgentCommandType, [example: string, summary: string]> = {
  search: [
    '{"type":"search","query":"type d\'entreprise et ville(s) en France"}',
    "cherche au registre public des entreprises et les place sur la carte. Il ne donne ni e-mail ni téléphone.",
  ],
  save_companies: [
    '{"type":"save_companies"}',
    "ajoute à la liste Entreprises les entreprises trouvées à l'écran.",
  ],
  create_prospects: [
    '{"type":"create_prospects"}',
    "crée une fiche prospect pour chaque entreprise trouvée dont le dirigeant est publié.",
  ],
  enrich: [
    '{"type":"enrich"}',
    "cherche au registre les entreprises des prospects pas encore reliées ; l'utilisateur confirme chacune.",
  ],
  mail_search: [
    '{"type":"mail_search","query":"recherche au format Gmail, vide pour la boîte de réception"}',
    "affiche des conversations Gmail. Tu n'en lis pas le contenu.",
  ],
  mail_draft: [
    '{"type":"mail_draft","to":"","subject":"...","body":"..."}',
    "prépare un e-mail dans l'éditeur. Tu ne l'envoies jamais.",
  ],
  open_map: ['{"type":"open_map"}', "affiche la carte des entreprises trouvées."],
  open_sheet: [
    '{"type":"open_sheet","list":"nom de liste, facultatif"}',
    "ouvre les prospects dans le Tableur.",
  ],
  to_list: [
    '{"type":"to_list","name":"nom de la liste"}',
    "range dans cette liste (créée si besoin) les prospects créés ici, sinon tous les prospects.",
  ],
  export_csv: [
    '{"type":"export_csv","list":"nom de liste, facultatif"}',
    "exporte les prospects en CSV, rendu dans la discussion pour être téléchargé.",
  ],
};

/** Consignes des commandes autorisées ; liste vide : toutes. */
export function describeCommands(types: readonly AgentCommandType[]): string {
  const chosen = types.length ? COMMAND_TYPES.filter((t) => types.includes(t)) : COMMAND_TYPES;
  return chosen.map((t) => `- ${SUMMARIES[t][0]} : ${SUMMARIES[t][1]}`).join("\n");
}

/** Exemples du chat : chacun déclenche ces commandes sans modèle (vérifié par les tests). */
export const COMMAND_EXAMPLES: [text: string, commands: AgentCommandType[]][] = [
  ["Trouve des agences web à Lyon puis affiche la carte", ["search", "open_map"]],
  ["Ouvre mes prospects dans le tableur", ["open_sheet"]],
  ["Range mes prospects dans la liste Test puis exporte en CSV", ["to_list", "export_csv"]],
  ["Exporte tous mes prospects en CSV", ["export_csv"]],
];
