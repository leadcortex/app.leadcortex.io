// src/server/companies/companies.mapper.server.ts

import {
  COMPANY_INTENTS,
  type Company,
  type CompanyIntent,
  type CompanyPatch,
  type ParsedCompanyInput,
} from "../../shared/domain/company";

import { companies } from "../db/auth-schema";

export type CompanyRow = typeof companies.$inferSelect;
export type CompanyInsert = typeof companies.$inferInsert;

const isIntent = (value: string): value is CompanyIntent =>
  (COMPANY_INTENTS as readonly string[]).includes(value);

export function rowToCompany(row: CompanyRow): Company {
  const company: Company = {
    id: row.id,
    name: row.name,
    domain: row.domain,
    industry: row.industry,
    location: row.location,
    size: row.size,
    revenue: row.revenue,
    employees: row.employees,
    intent: isIntent(row.intent) ? row.intent : "warm",
    saved: row.saved,
    tags: row.tags,
  };
  const optional = {
    companyLogoUrl: row.companyLogoUrl,
    linkedin: row.linkedinUrl,
    website: row.websiteUrl,
    description: row.description,
    notes: row.notes,
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value !== null) Object.assign(company, { [key]: value });
  }
  return company;
}

export function inputToInsert(input: ParsedCompanyInput, userId: string): CompanyInsert {
  return {
    userId,
    name: input.name,
    domain: input.domain,
    industry: input.industry,
    location: input.location,
    size: input.size,
    revenue: input.revenue,
    employees: input.employees,
    intent: input.intent,
    saved: input.saved ?? false,
    companyLogoUrl: input.companyLogoUrl ?? null,
    linkedinUrl: input.linkedin ?? null,
    websiteUrl: input.website ?? null,
    description: input.description ?? null,
    notes: input.notes ?? null,
    tags: input.tags ?? [],
  };
}

const PATCH_COLUMNS = {
  name: "name",
  domain: "domain",
  industry: "industry",
  location: "location",
  size: "size",
  revenue: "revenue",
  employees: "employees",
  intent: "intent",
  saved: "saved",
  companyLogoUrl: "companyLogoUrl",
  linkedin: "linkedinUrl",
  website: "websiteUrl",
  description: "description",
  notes: "notes",
  tags: "tags",
} as const satisfies Record<keyof CompanyPatch, keyof CompanyInsert>;

export function patchToUpdate(patch: CompanyPatch): Partial<CompanyInsert> {
  const update: Partial<CompanyInsert> = {};
  for (const key of Object.keys(PATCH_COLUMNS) as (keyof CompanyPatch)[]) {
    const value = patch[key];
    if (value !== undefined) Object.assign(update, { [PATCH_COLUMNS[key]]: value });
  }
  update.updatedAt = new Date();
  return update;
}
