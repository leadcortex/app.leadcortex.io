// src/server/prospects/prospects.mapper.server.ts

import {
  LEAD_STAGES,
  LEAD_STATUSES,
  type Lead,
  type LeadPatch,
  type LeadStage,
  type LeadStatus,
  type ParsedLeadInput,
} from "../../shared/domain/lead";

import { prospects } from "../db/auth-schema";

export type ProspectRow = typeof prospects.$inferSelect;
export type ProspectInsert = typeof prospects.$inferInsert;

const isStatus = (value: string): value is LeadStatus =>
  (LEAD_STATUSES as readonly string[]).includes(value);
const isStage = (value: string): value is LeadStage =>
  (LEAD_STAGES as readonly string[]).includes(value);

export function rowToLead(row: ProspectRow): Lead {
  const lead: Lead = {
    id: row.id,
    name: row.name,
    title: row.title,
    company: row.companyName ?? "",
    industry: row.industry,
    location: row.location,
    status: isStatus(row.status) ? row.status : "queued",
    score: row.score ?? null,
    saved: row.saved,
    tags: row.tags ?? [],
  };
  const optional = {
    email: row.email,
    phone: row.phone,
    signal: row.signal,
    stage: row.stage && isStage(row.stage) ? row.stage : null,
    avatarUrl: row.avatarUrl,
    companyLogoUrl: row.companyLogoUrl,
    linkedin: row.linkedinUrl,
    website: row.websiteUrl,
    notes: row.notes,
    nextFollowUpAt: row.nextFollowUpAt?.toISOString(),
    lastContactedAt: row.lastContactedAt?.toISOString(),
    deletedAt: row.deletedAt?.toISOString(),
    position: row.position,
    // 0 = pages automatiques : inutile de l'envoyer.
    page: row.page || undefined,
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value !== null && value !== undefined) Object.assign(lead, { [key]: value });
  }
  return lead;
}

export function inputToInsert(input: ParsedLeadInput, userId: string): ProspectInsert {
  return {
    userId,
    name: input.name,
    title: input.title,
    companyName: input.company || null,
    industry: input.industry,
    location: input.location,
    status: input.status,
    score: input.score,
    email: input.email?.toLowerCase() ?? null,
    phone: input.phone ?? null,
    signal: input.signal ?? null,
    stage: input.stage ?? null,
    saved: input.saved ?? false,
    avatarUrl: input.avatarUrl ?? null,
    companyLogoUrl: input.companyLogoUrl ?? null,
    linkedinUrl: input.linkedin ?? null,
    websiteUrl: input.website ?? null,
    tags: input.tags ?? [],
    notes: input.notes ?? null,
    nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null,
  };
}

const PATCH_COLUMNS = {
  name: "name",
  title: "title",
  company: "companyName",
  industry: "industry",
  location: "location",
  status: "status",
  score: "score",
  email: "email",
  phone: "phone",
  signal: "signal",
  stage: "stage",
  saved: "saved",
  avatarUrl: "avatarUrl",
  companyLogoUrl: "companyLogoUrl",
  linkedin: "linkedinUrl",
  website: "websiteUrl",
  tags: "tags",
  notes: "notes",
  nextFollowUpAt: "nextFollowUpAt",
} as const satisfies Record<keyof LeadPatch, keyof ProspectInsert>;

export function patchToUpdate(patch: LeadPatch): Partial<ProspectInsert> {
  const update: Partial<ProspectInsert> = {};
  for (const key of Object.keys(PATCH_COLUMNS) as (keyof LeadPatch)[]) {
    let value: unknown = patch[key];
    if (value === undefined) continue;
    if (key === "company" && value === "") value = null;
    if (key === "email" && typeof value === "string") value = value.toLowerCase();
    if (key === "nextFollowUpAt" && typeof value === "string") value = new Date(value);
    Object.assign(update, { [PATCH_COLUMNS[key]]: value });
  }
  update.updatedAt = new Date();
  return update;
}
