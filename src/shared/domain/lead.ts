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
};

export const shortText = z.string().trim().max(200);
export const webLink = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => /^https?:\/\//i.test(value) && URL.canParse(value), "Lien invalide.");
export const secureLink = webLink.refine((value) => /^https:/i.test(value), "Lien https requis.");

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
  avatarUrl: secureLink,
  companyLogoUrl: secureLink,
  linkedin: webLink,
  website: webLink,
  tags: z.array(z.string().trim().min(1).max(60)).max(50),
  notes: z.string().max(5000),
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
});

export type LeadPatch = z.infer<typeof leadPatchSchema>;

export const leadIdSchema = z.strictObject({ id: z.uuid() });

export const updateLeadSchema = z.strictObject({ id: z.uuid(), patch: leadPatchSchema });

export const listLeadsSchema = z
  .strictObject({
    limit: z.number().int().min(1).max(LEAD_PAGE_MAX).default(50),
    offset: z.number().int().min(0).max(100_000).default(0),
  })
  .default({ limit: 50, offset: 0 });

export type ListLeadsInput = z.output<typeof listLeadsSchema>;

export type LeadPage = { leads: Lead[]; nextOffset: number | null };
