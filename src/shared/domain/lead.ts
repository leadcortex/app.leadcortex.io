// src/shared/domain/lead.ts

import { z } from "zod";

export const LEAD_STATUSES = ["enriched", "enriching", "scored", "queued"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STAGES = ["new", "contacted", "replied", "meeting", "won", "lost"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_PAGE_MAX = 100;

export type Lead = {
  id: string;
  name: string;
  title: string;
  company: string;
  industry: string;
  location: string;
  status: LeadStatus;
  score: number | null;
  email?: string;
  phone?: string;
  signal?: string;
  stage?: LeadStage;
  saved?: boolean;
  avatarUrl?: string;
  companyLogoUrl?: string;
  linkedin?: string;
  website?: string;
  tags?: string[];
  notes?: string;
  nextFollowUpAt?: string;
  lastContactedAt?: string;
  deletedAt?: string;
  /** Ordre global du tableur ; absent = jamais rangé (affiché après). */
  position?: number;
  /** Page de « Tous les prospects » ; 0 partout = pages automatiques. */
  page?: number;
};

export const shortText = z.string().trim().max(200);
export const webLink = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => /^https?:\/\//i.test(value) && URL.canParse(value), "Lien invalide.");
export const secureLink = webLink.refine((value) => /^https:/i.test(value), "Lien https requis.");
// Image recadrée dans le navigateur : PNG, JPEG ou WebP en base64, jamais SVG ni HTML.
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const imageLink = z.union([
  secureLink,
  z.string().max(400_000).regex(IMAGE_DATA_URL, "Image invalide."),
]);
export const isoDate = z.iso.datetime({ offset: true });

const leadFields = {
  name: z.string().trim().min(1).max(200),
  title: shortText,
  company: shortText,
  industry: shortText,
  location: shortText,
  status: z.enum(LEAD_STATUSES),
  score: z.number().min(0).max(10).nullable(),
  email: z.string().trim().max(320).pipe(z.email()),
  phone: z.string().trim().max(50),
  signal: z.string().trim().max(500),
  stage: z.enum(LEAD_STAGES),
  saved: z.boolean(),
  avatarUrl: imageLink,
  companyLogoUrl: imageLink,
  linkedin: webLink,
  website: webLink,
  tags: z.array(z.string().trim().min(1).max(60)).max(50),
  notes: z.string().max(5000),
  nextFollowUpAt: isoDate,
};

export const leadInputSchema = z.strictObject({
  ...leadFields,
  title: leadFields.title.default(""),
  company: leadFields.company.default(""),
  industry: leadFields.industry.default(""),
  location: leadFields.location.default(""),
  status: leadFields.status.default("queued"),
  score: leadFields.score.default(null),
  email: leadFields.email.optional(),
  phone: leadFields.phone.optional(),
  signal: leadFields.signal.optional(),
  stage: leadFields.stage.optional(),
  saved: leadFields.saved.optional(),
  avatarUrl: leadFields.avatarUrl.optional(),
  companyLogoUrl: leadFields.companyLogoUrl.optional(),
  linkedin: leadFields.linkedin.optional(),
  website: leadFields.website.optional(),
  tags: leadFields.tags.optional(),
  notes: leadFields.notes.optional(),
  nextFollowUpAt: leadFields.nextFollowUpAt.optional(),
});

export type LeadInput = z.input<typeof leadInputSchema>;
export type ParsedLeadInput = z.output<typeof leadInputSchema>;

const nullable = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

export const leadPatchSchema = z.strictObject({
  name: leadFields.name.optional(),
  title: leadFields.title.optional(),
  company: leadFields.company.optional(),
  industry: leadFields.industry.optional(),
  location: leadFields.location.optional(),
  status: leadFields.status.optional(),
  score: leadFields.score.optional(),
  email: nullable(leadFields.email),
  phone: nullable(leadFields.phone),
  signal: nullable(leadFields.signal),
  stage: nullable(leadFields.stage),
  saved: leadFields.saved.optional(),
  avatarUrl: nullable(leadFields.avatarUrl),
  companyLogoUrl: nullable(leadFields.companyLogoUrl),
  linkedin: nullable(leadFields.linkedin),
  website: nullable(leadFields.website),
  tags: leadFields.tags.optional(),
  notes: nullable(leadFields.notes),
  nextFollowUpAt: nullable(leadFields.nextFollowUpAt),
});

export type LeadPatch = z.infer<typeof leadPatchSchema>;

export const leadIdSchema = z.strictObject({ id: z.uuid() });

export const updateLeadSchema = z.strictObject({ id: z.uuid(), patch: leadPatchSchema });

export const listLeadsSchema = z
  .strictObject({
    limit: z.number().int().min(1).max(LEAD_PAGE_MAX).default(50),
    offset: z.number().int().min(0).max(100_000).default(0),
    trash: z.boolean().optional(),
  })
  .default({ limit: 50, offset: 0 });

export type ListLeadsInput = z.output<typeof listLeadsSchema>;

export type LeadPage = { leads: Lead[]; nextOffset: number | null };

export const LEAD_BULK_MAX = 500;
export const LEAD_IMPORT_MAX = 200;
// Au-delà, la création et l'import sont refusés (quota par utilisateur).
export const LEAD_TOTAL_MAX = 20_000;

export const leadIdsSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(LEAD_BULK_MAX),
});

export const bulkUpdateLeadsSchema = z.strictObject({
  ids: leadIdsSchema.shape.ids,
  patch: leadPatchSchema.pick({ stage: true, saved: true, nextFollowUpAt: true }),
});

export const importLeadsSchema = z.strictObject({
  leads: z.array(leadInputSchema).min(1).max(LEAD_IMPORT_MAX),
});

export type ImportLeadsResult = { created: Lead[]; duplicates: number };

export const ACTIVITY_KINDS = ["note", "call", "email", "meeting", "task"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export type LeadActivity = {
  id: string;
  prospectId: string;
  kind: ActivityKind;
  title: string;
  body?: string;
  dueAt?: string;
  doneAt?: string;
  createdAt: string;
};

export const listActivitiesSchema = z.strictObject({ prospectId: z.uuid() });

export const createActivitySchema = z.strictObject({
  prospectId: z.uuid(),
  kind: z.enum(ACTIVITY_KINDS),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(5000).optional(),
  dueAt: isoDate.optional(),
  done: z.boolean().optional(),
});

export const updateActivitySchema = z.strictObject({ id: z.uuid(), done: z.boolean() });

export const activityIdSchema = z.strictObject({ id: z.uuid() });

/**
 * Prépare des données venues de l'interface ou d'un CSV pour le serveur :
 * complète un lien sans protocole, retire les champs optionnels invalides
 * au lieu de tout refuser. Renvoie null si le nom manque.
 */
export function toLeadInput(raw: Record<string, unknown>): ParsedLeadInput | null {
  const draft: Record<string, unknown> = {};
  for (const key of Object.keys(leadInputSchema.shape)) {
    let value = raw[key];
    if (value === undefined || value === null || value === "") continue;
    if ((key === "linkedin" || key === "website") && typeof value === "string") {
      const trimmed = value.trim();
      if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) value = `https://${trimmed}`;
    }
    draft[key] = value;
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = leadInputSchema.safeParse(draft);
    if (result.success) return result.data;
    const keys = new Set(result.error.issues.map((issue) => String(issue.path[0] ?? "")));
    if (keys.has("name") || keys.has("")) return null;
    for (const key of keys) delete draft[key];
  }
  return null;
}
