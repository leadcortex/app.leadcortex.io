// src/server/sequences/sequences.schema.ts
// Schémas d'entrée des séquences et types renvoyés au navigateur.
// Sans dépendance serveur : importable par le front (types uniquement).

import { z } from "zod";

import type { GeneratedSequence } from "./sequence-ai.server";
import { TEMPLATE_VARIABLES, TemplateError, renderTemplate } from "./template";

export const SEQUENCE_MAX = 200;
export const STEP_MAX = 12;
export const ENROLL_BATCH_MAX = 500;
export const ENROLLMENT_MAX = 20_000;

export const SEQUENCE_STATUSES = ["draft", "active", "paused", "archived"] as const;
export const STEP_TYPES = ["email", "linkedin", "call"] as const;
export const ENROLLMENT_STATUSES = [
  "active",
  "paused",
  "replied",
  "finished",
  "unsubscribed",
  "error",
] as const;

export type SequenceStatus = (typeof SEQUENCE_STATUSES)[number];
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export type SequenceStepRecord = {
  id: string;
  position: number;
  type: (typeof STEP_TYPES)[number];
  /** Jours depuis l'inscription (cumulés). */
  delayDays: number;
  subject: string;
  body: string;
};

export type SequenceRecord = {
  id: string;
  name: string;
  goal: string;
  status: SequenceStatus;
  steps: SequenceStepRecord[];
  /** Nombre d'inscriptions par statut. */
  stats: Record<EnrollmentStatus, number>;
  createdAt: string;
  updatedAt: string;
};

export type EnrollmentRecord = {
  id: string;
  sequenceId: string;
  prospectId: string;
  prospectName: string;
  company: string;
  status: EnrollmentStatus;
  currentStep: number;
  nextRunAt: string | null;
  lastSentAt: string | null;
  lastError: string;
  createdAt: string;
  updatedAt: string;
};

export type EnrollResult = {
  enrolled: EnrollmentRecord[];
  refused: { prospectId: string; reason: string }[];
};

// Toutes les variables remplies : seules restent les erreurs de syntaxe.
const FILLED = Object.fromEntries(TEMPLATE_VARIABLES.map((name) => [name, "x"]));
function templateIssue(text: string): string | null {
  try {
    renderTemplate(text, FILLED);
    return null;
  } catch (error) {
    if (error instanceof TemplateError) return error.message;
    throw error;
  }
}

const stepSchema = z
  .strictObject({
    type: z.enum(STEP_TYPES),
    delayDays: z.int().min(0).max(365),
    subject: z.string().trim().max(200).default(""),
    body: z.string().trim().min(1).max(5000),
  })
  .superRefine((step, ctx) => {
    if (step.type === "email" && !step.subject) {
      ctx.addIssue({ code: "custom", path: ["subject"], message: "Objet requis." });
    }
    for (const key of ["subject", "body"] as const) {
      const issue = templateIssue(step[key]);
      if (issue) ctx.addIssue({ code: "custom", path: [key], message: issue });
    }
  });

const stepsSchema = z
  .array(stepSchema)
  .min(1)
  .max(STEP_MAX)
  .refine(
    (steps) => steps.every((step, i) => i === 0 || step.delayDays >= steps[i - 1]!.delayDays),
    { message: "Les délais doivent être croissants." },
  );

const sequenceFields = {
  name: z.string().trim().min(1).max(120),
  goal: z.string().trim().max(500),
  status: z.enum(SEQUENCE_STATUSES),
  steps: stepsSchema,
};

const idSchema = z.strictObject({ id: z.uuid() });
const prospectIds = z
  .array(z.uuid())
  .min(1)
  .max(ENROLL_BATCH_MAX)
  .transform((ids) => [...new Set(ids)]);

export const sequenceIdSchema = idSchema;
export const createSequenceSchema = z.strictObject({
  ...sequenceFields,
  goal: sequenceFields.goal.default(""),
  status: sequenceFields.status.default("draft"),
});
export const updateSequenceSchema = z.strictObject({
  id: z.uuid(),
  patch: z
    .strictObject(sequenceFields)
    .partial()
    .refine((patch) => Object.keys(patch).length > 0),
});
export const enrollSchema = z.strictObject({ sequenceId: z.uuid(), prospectIds });
export const previewStepSchema = z.strictObject({
  sequenceId: z.uuid(),
  stepId: z.uuid(),
  prospectId: z.uuid(),
});

export type CreateSequenceInput = z.output<typeof createSequenceSchema>;
export type UpdateSequenceInput = z.output<typeof updateSequenceSchema>;
export type EnrollInput = z.output<typeof enrollSchema>;
export type PreviewStepInput = z.output<typeof previewStepSchema>;
export type SequenceId = z.output<typeof idSchema>;

/** Séquence produite par l'IA → entrée de création (brouillon). Lève une ZodError si non conforme. */
export function generatedToCreateInput(generated: GeneratedSequence): CreateSequenceInput {
  return createSequenceSchema.parse({
    name: generated.name.trim().slice(0, 120) || "Séquence générée",
    goal: generated.objective.trim().slice(0, 500),
    status: "draft",
    steps: generated.steps.map((step) => ({
      type: step.type,
      delayDays: step.delay,
      subject: step.type === "email" ? step.subject : "",
      body: step.content,
    })),
  });
}
