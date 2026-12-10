// src/shared/domain/agent.ts
//
// Agent IA : les seules commandes que l'espace sait exécuter pour de vrai, et le
// plan de secours (mots-clés) quand aucune clé d'IA n'est enregistrée.

import { z } from "zod";

import { COMMAND_SCHEMAS, COMMAND_TYPES, type AgentCommandType } from "./agent-commands";
import { attachedFilesSchema } from "./attachments";

export const MAX_COMMANDS = 6;
export const MAX_AGENT_FILES = 5;
export const MAX_AGENT_FILE_CHARS = 40_000;

export const agentCommandSchema = z.discriminatedUnion(
  "type",
  Object.values(COMMAND_SCHEMAS) as [
    (typeof COMMAND_SCHEMAS)[AgentCommandType],
    ...(typeof COMMAND_SCHEMAS)[AgentCommandType][],
  ],
);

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
  /** Commandes retenues par le superviseur ; null : toutes (fichiers joints), vide : aucune. */
  allowed: z.array(z.enum(COMMAND_TYPES)).max(COMMAND_TYPES.length).nullable().default(null),
  /** Relance : commandes déjà tentées qui ont échoué (commande en JSON + sortie). */
  failures: z
    .array(z.object({ command: z.string().max(600), output: z.string().max(600) }))
    .max(3)
    .default([]),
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
  const questions = outer.data.questions
    .flatMap((q) => {
      const parsed = agentQuestionSchema.safeParse(q);
      return parsed.success ? [parsed.data] : [];
    })
    .slice(0, 4);
  const reply = outer.data.reply.trim();
  if (!reply && !commands.length && !questions.length) return null;
  return questions.length ? { reply, commands, questions } : { reply, commands };
}

export { ruleBasedCommands } from "./agent-supervisor";
