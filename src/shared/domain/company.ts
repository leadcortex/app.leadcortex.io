// src/shared/domain/company.ts

import { z } from "zod";

import { imageLink, shortText, webLink } from "./lead";

export const COMPANY_INTENTS = ["hot", "warm", "cold"] as const;
export type CompanyIntent = (typeof COMPANY_INTENTS)[number];

export const COMPANY_PAGE_MAX = 100;

export type Company = {
  id: string;
  name: string;
  domain: string;
  industry: string;
  location: string;
  size: string;
  revenue: string;
  employees: number;
  intent: CompanyIntent;
  saved?: boolean;
  companyLogoUrl?: string;
  linkedin?: string;
  website?: string;
  description?: string;
  notes?: string;
  tags?: string[];
};

const companyFields = {
  name: z.string().trim().min(1).max(200),
  domain: shortText,
  industry: shortText,
  location: shortText,
  size: shortText,
  revenue: shortText,
  employees: z.number().int().min(0).max(10_000_000),
  intent: z.enum(COMPANY_INTENTS),
  saved: z.boolean(),
  // Logo recadré dans le navigateur (data URL) ou lien https, comme pour les prospects.
  companyLogoUrl: imageLink,
  linkedin: webLink,
  website: webLink,
  description: z.string().max(5000),
  notes: z.string().max(5000),
  tags: z.array(z.string().trim().min(1).max(60)).max(50),
};

export const companyInputSchema = z.strictObject({
  ...companyFields,
  domain: companyFields.domain.default(""),
  industry: companyFields.industry.default(""),
  location: companyFields.location.default(""),
  size: companyFields.size.default(""),
  revenue: companyFields.revenue.default(""),
  employees: companyFields.employees.default(0),
  intent: companyFields.intent.default("warm"),
  saved: companyFields.saved.optional(),
  companyLogoUrl: companyFields.companyLogoUrl.optional(),
  linkedin: companyFields.linkedin.optional(),
  website: companyFields.website.optional(),
  description: companyFields.description.optional(),
  notes: companyFields.notes.optional(),
  tags: companyFields.tags.optional(),
});

export type CompanyInput = z.input<typeof companyInputSchema>;
export type ParsedCompanyInput = z.output<typeof companyInputSchema>;

const nullable = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

export const companyPatchSchema = z.strictObject({
  name: companyFields.name.optional(),
  domain: companyFields.domain.optional(),
  industry: companyFields.industry.optional(),
  location: companyFields.location.optional(),
  size: companyFields.size.optional(),
  revenue: companyFields.revenue.optional(),
  employees: companyFields.employees.optional(),
  intent: companyFields.intent.optional(),
  saved: companyFields.saved.optional(),
  companyLogoUrl: nullable(companyFields.companyLogoUrl),
  linkedin: nullable(companyFields.linkedin),
  website: nullable(companyFields.website),
  description: nullable(companyFields.description),
  notes: nullable(companyFields.notes),
  tags: companyFields.tags.optional(),
});

export type CompanyPatch = z.infer<typeof companyPatchSchema>;

export const companyIdSchema = z.strictObject({ id: z.uuid() });

export const updateCompanySchema = z.strictObject({ id: z.uuid(), patch: companyPatchSchema });

export const listCompaniesSchema = z
  .strictObject({
    limit: z.number().int().min(1).max(COMPANY_PAGE_MAX).default(50),
    offset: z.number().int().min(0).max(100_000).default(0),
  })
  .default({ limit: 50, offset: 0 });

export type ListCompaniesInput = z.output<typeof listCompaniesSchema>;

export type CompanyPage = { companies: Company[]; nextOffset: number | null };
