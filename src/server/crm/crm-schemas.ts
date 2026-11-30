// src/server/crm/crm-schemas.ts
//
// Validation stricte des données CRM envoyées par le navigateur. Tout ce qui
// n'est pas décrit ici est retiré avant l'écriture en base (zod "strip").

import { z } from "zod";

export const CRM_KINDS = ["lead", "company", "deal", "task", "sequence"] as const;
export type CrmKind = (typeof CRM_KINDS)[number];

export const MAX_RECORDS_PER_KIND = 10_000;
export const MAX_OPERATIONS_PER_SYNC = 100;

const SHORT = 300;
const LONG = 20_000;
const MAX_IMAGE_DATA_URL = 600_000;

export const clientIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_.:-]+$/, "Identifiant invalide.");

const shortText = z.string().max(SHORT);
const longText = z.string().max(LONG);
const tags = z.array(z.string().max(80)).max(50);
const isoish = z.string().max(64);

// Les images sont soit une URL http(s), soit une image en data URL produite par
// le recadreur (png/jpeg/webp/gif uniquement : pas de SVG, pas de javascript:).
const imageUrl = z
  .string()
  .max(MAX_IMAGE_DATA_URL)
  .refine(
    (value) =>
      value === "" ||
      /^https?:\/\/[^\s]+$/i.test(value) ||
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value),
    "Image invalide.",
  );

const webUrl = z
  .string()
  .max(2048)
  .refine(
    (value) => value === "" || !/^\s*(javascript|data|vbscript):/i.test(value),
    "Lien invalide.",
  );

export const leadSchema = z.object({
  name: shortText,
  title: shortText,
  company: shortText,
  industry: shortText,
  location: shortText,
  status: z.enum(["enriched", "enriching", "scored", "queued"]),
  score: z.number().min(0).max(100).nullable(),
  email: z.string().max(320).optional(),
  phone: z.string().max(64).optional(),
  signal: shortText.optional(),
  stage: z.enum(["new", "contacted", "replied", "meeting", "won", "lost"]).optional(),
  saved: z.boolean().optional(),
  avatarUrl: imageUrl.optional(),
  companyLogoUrl: imageUrl.optional(),
  tags: tags.optional(),
  notes: longText.optional(),
});

export const companySchema = z.object({
  name: shortText,
  domain: shortText,
  industry: shortText,
  location: shortText,
  size: shortText,
  revenue: shortText,
  employees: z.number().int().min(0).max(100_000_000),
  intent: z.enum(["hot", "warm", "cold"]),
  saved: z.boolean().optional(),
  companyLogoUrl: imageUrl.optional(),
  linkedin: webUrl.optional(),
  website: webUrl.optional(),
  description: longText.optional(),
  notes: longText.optional(),
  tags: tags.optional(),
});

export const dealSchema = z.object({
  name: shortText,
  company: shortText,
  contact: shortText,
  amount: z.number().min(0).max(1e12),
  stage: z.enum(["qualified", "proposal", "negotiation", "won", "lost"]),
  probability: z.number().min(0).max(100),
  close: isoish,
});

export const taskSchema = z.object({
  title: shortText,
  type: z.enum(["call", "email", "linkedin", "follow-up"]),
  contact: shortText,
  due: isoish,
  priority: z.enum(["high", "med", "low"]),
  done: z.boolean(),
  description: longText.optional(),
  dueDate: isoish.optional(),
  dueTime: isoish.optional(),
  recurrence: z.enum(["none", "daily", "weekdays", "weekly", "monthly", "yearly"]).optional(),
  reminder: z.enum(["none", "5m", "15m", "1h", "1d"]).optional(),
  category: shortText.optional(),
  tags: tags.optional(),
  status: z.enum(["todo", "in-progress", "blocked", "done"]).optional(),
  subtasks: z
    .array(z.object({ id: clientIdSchema, title: shortText, done: z.boolean() }))
    .max(100)
    .optional(),
  estimate: z.number().min(0).max(100_000).optional(),
  createdAt: isoish.optional(),
  completedAt: isoish.optional(),
});

const sequenceStepSchema = z.object({
  id: clientIdSchema,
  type: z.enum(["email", "linkedin", "call"]),
  subject: shortText.optional(),
  content: z.string().max(10_000),
  delay: z.number().int().min(0).max(365),
});

const sequenceSettingsSchema = z.object({
  dailyLimit: z.number().int().min(0).max(10_000),
  sendWindowStart: z.string().max(5),
  sendWindowEnd: z.string().max(5),
  sendDays: z.array(z.string().max(16)).max(7),
  timezone: z.string().max(64),
  stopOnReply: z.boolean(),
  trackOpens: z.boolean(),
  trackClicks: z.boolean(),
  priority: z.enum(["low", "normal", "high"]),
});

export const sequenceSchema = z.object({
  name: shortText,
  steps: z.number().int().min(0).max(1000),
  leads: z.number().int().min(0).max(10_000_000),
  opens: z.string().max(16),
  replies: z.string().max(16),
  status: z.enum(["active", "paused", "draft"]),
  description: longText.optional(),
  objective: longText.optional(),
  audience: longText.optional(),
  tags: tags.optional(),
  stepsDetail: z.array(sequenceStepSchema).max(30).optional(),
  settings: sequenceSettingsSchema.optional(),
  createdAt: isoish.optional(),
});

export const crmDataSchemas = {
  lead: leadSchema,
  company: companySchema,
  deal: dealSchema,
  task: taskSchema,
  sequence: sequenceSchema,
} as const satisfies Record<CrmKind, z.ZodType>;

const position = z.number().finite();

const upsertSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("lead"), id: clientIdSchema, position, data: leadSchema }),
  z.object({ kind: z.literal("company"), id: clientIdSchema, position, data: companySchema }),
  z.object({ kind: z.literal("deal"), id: clientIdSchema, position, data: dealSchema }),
  z.object({ kind: z.literal("task"), id: clientIdSchema, position, data: taskSchema }),
  z.object({ kind: z.literal("sequence"), id: clientIdSchema, position, data: sequenceSchema }),
]);

export const syncInputSchema = z
  .object({
    upserts: z.array(upsertSchema).max(MAX_OPERATIONS_PER_SYNC).default([]),
    deletes: z
      .array(z.object({ kind: z.enum(CRM_KINDS), id: clientIdSchema }))
      .max(MAX_OPERATIONS_PER_SYNC)
      .default([]),
  })
  .refine(
    (value) => value.upserts.length + value.deletes.length <= MAX_OPERATIONS_PER_SYNC,
    "Trop d'opérations dans une seule requête.",
  );

export type CrmSyncInput = z.input<typeof syncInputSchema>;
export type CrmUpsert = z.infer<typeof upsertSchema>;
