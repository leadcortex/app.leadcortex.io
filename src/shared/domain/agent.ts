// src/shared/domain/agent.ts
//
// Agent IA : les seules commandes que l'espace sait exécuter pour de vrai, et le
// plan de secours (mots-clés) quand aucune clé d'IA n'est enregistrée.

import { z } from "zod";

import { attachedFilesSchema } from "./attachments";
import { extractPlaces } from "./map";

export const MAX_COMMANDS = 6;
export const MAX_AGENT_FILES = 5;
export const MAX_AGENT_FILE_CHARS = 40_000;

export const agentCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("search"), query: z.string().trim().min(3).max(300) }),
  z.object({ type: z.literal("save_companies") }),
  z.object({ type: z.literal("create_prospects") }),
  z.object({ type: z.literal("enrich") }),
  z.object({ type: z.literal("mail_search"), query: z.string().trim().max(300) }),
  // Prépare un message dans l'éditeur : l'envoi reste un clic de l'utilisateur.
  z.object({
    type: z.literal("mail_draft"),
    to: z.string().max(300).catch(""),
    subject: z.string().max(300),
    body: z.string().max(8_000),
  }),
]);

export type AgentCommand = z.infer<typeof agentCommandSchema>;

export const agentRequestSchema = z.strictObject({
  instruction: z.string().trim().min(3).max(4_000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2_000) }))
    .max(8),
  /** Ce qui est déjà à l'écran, pour comprendre « ajoute-les ». */
  found: z.number().int().min(0).max(10_000),
  files: attachedFilesSchema(MAX_AGENT_FILE_CHARS, MAX_AGENT_FILES),
  brand: z.string().max(20),
  model: z.string().max(60),
});

export type AgentRequest = z.infer<typeof agentRequestSchema>;

/** Question à choix que l'agent pose sous forme de formulaire. */
export const agentQuestionSchema = z.object({
  q: z.string().trim().min(1).max(200),
  options: z.array(z.string().trim().min(1).max(80)).max(8).catch([]),
  multiple: z.boolean().catch(false),
});
export type AgentQuestion = z.infer<typeof agentQuestionSchema>;

export type AgentPlan = {
  reply: string;
  commands: AgentCommand[];
  questions?: AgentQuestion[];
  /** Modèle qui a réellement répondu ; null : plan par mots-clés. */
  model: string | null;
  note: string | null;
};

/** Plan lu dans la réponse de l'IA. Une commande inconnue ou mal formée est ignorée. */
export function parseAgentReply(
  value: unknown,
): { reply: string; commands: AgentCommand[]; questions?: AgentQuestion[] } | null {
  const outer = z
    .object({
      reply: z.string().max(8_000).catch(""),
      commands: z.array(z.unknown()).catch([]),
      questions: z.array(z.unknown()).catch([]),
    })
    .safeParse(value);
  if (!outer.success) return null;
  const commands = outer.data.commands
    .flatMap((c) => {
      const parsed = agentCommandSchema.safeParse(c);
      return parsed.success ? [parsed.data] : [];
    })
    .slice(0, MAX_COMMANDS);
  const questions = outer.data.questions.flatMap((q) => {
    const parsed = agentQuestionSchema.safeParse(q);
    return parsed.success ? [parsed.data] : [];
  }).slice(0, 4);
  const reply = outer.data.reply.trim();
  if (!reply && !commands.length && !questions.length) return null;
  return questions.length ? { reply, commands, questions } : { reply, commands };
}

/** « … à Lyon et crée les prospects » : la suite n’est pas un second lieu. */
const NEXT_ACTION =
  /\s*(?:,|\bet\b|\bpuis\b)\s+(?=(?:les\s+)?(?:ajoute|enregistre|cr[eé]|importe|garde|enrichi|compl[eè]te|montre))/i;

/** Sans IA : on reconnaît les verbes courants. */
export function ruleBasedCommands(instruction: string): AgentCommand[] {
  const text = instruction.toLowerCase();
  const commands: AgentCommand[] = [];
  const mail = /\b(e-?mails?|mails?|messages?|bo[iî]te)\b/.test(text);
  const adds = /\b(ajoute|enregistre|cr[eé]{1,2}e|importe|garde)/.test(text);
  if (!mail && extractPlaces(instruction).length > 0) {
    commands.push({ type: "search", query: instruction.split(NEXT_ACTION)[0]!.slice(0, 300) });
  }
  if (adds && /\bentreprises?\b/.test(text)) commands.push({ type: "save_companies" });
  if (adds && /\b(prospects?|contacts?|dirigeants?|fiches?)\b/.test(text)) {
    commands.push({ type: "create_prospects" });
  }
  if (/enrichi|compl[eè]te|siren|registre/.test(text)) commands.push({ type: "enrich" });
  if (mail) {
    const from = /\b(?:de|from)\s+([\w.@-]{3,})/.exec(text)?.[1];
    const query = /non lus?/.test(text) ? "is:unread" : from ? `from:${from}` : "";
    commands.push({ type: "mail_search", query });
  }
  return commands;
}
