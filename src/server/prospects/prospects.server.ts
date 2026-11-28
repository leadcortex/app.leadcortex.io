// src/server/prospects/prospects.server.ts

import { and, desc, eq } from "drizzle-orm";
import type { z } from "zod";

import {
  leadIdSchema,
  leadInputSchema,
  listLeadsSchema,
  updateLeadSchema,
  type Lead,
  type LeadPage,
  type ListLeadsInput,
  type ParsedLeadInput,
} from "../../shared/domain/lead";
import { getCurrentUser } from "../auth/session.server";
import { prospects } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { assertCreateQuota } from "../security/create-quota.server";
import { inputToInsert, patchToUpdate, rowToLead } from "./prospects.mapper.server";

export type LeadId = z.output<typeof leadIdSchema>;
export type UpdateLeadInput = z.output<typeof updateLeadSchema>;

const NOT_FOUND = "Prospect introuvable.";

class LeadNotFound extends Error {
  constructor() {
    super(NOT_FOUND);
  }
}

function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Données de prospect invalides.");
  return result.data;
}

export const parseListLeads = (data: unknown): ListLeadsInput =>
  parseOrRefuse(listLeadsSchema, data);
export const parseLeadId = (data: unknown): LeadId => parseOrRefuse(leadIdSchema, data);
export const parseCreateLead = (data: unknown): ParsedLeadInput =>
  parseOrRefuse(leadInputSchema, data);
export const parseUpdateLead = (data: unknown): UpdateLeadInput =>
  parseOrRefuse(updateLeadSchema, data);

async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof LeadNotFound) throw new Error(NOT_FOUND);
    const code =
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause
        ? String(error.cause.code)
        : "inconnu";
    const kind = error instanceof Error ? error.constructor.name : typeof error;
    console.error(`Prospects : échec (${kind}, code ${code}).`);
    throw new Error("L'opération sur les prospects a échoué.");
  }
}

function found<T>(row: T | undefined): T {
  if (!row) throw new LeadNotFound();
  return row;
}

export async function listLeadsForRequest(
  request: Request,
  data: ListLeadsInput,
): Promise<LeadPage> {
  const user = await requireUser(request, false);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .select()
        .from(prospects)
        .where(eq(prospects.userId, user.id))
        .orderBy(desc(prospects.createdAt), desc(prospects.id))
        .limit(data.limit + 1)
        .offset(data.offset),
    );
    const hasMore = rows.length > data.limit;
    return {
      leads: rows.slice(0, data.limit).map(rowToLead),
      nextOffset: hasMore ? data.offset + data.limit : null,
    };
  });
}

export async function getLeadForRequest(request: Request, data: LeadId): Promise<Lead> {
  const user = await requireUser(request, false);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .select()
        .from(prospects)
        .where(and(eq(prospects.userId, user.id), eq(prospects.id, data.id)))
        .limit(1),
    );
    return rowToLead(found(row));
  });
}

export async function createLeadForRequest(request: Request, data: ParsedLeadInput): Promise<Lead> {
  const user = await requireUser(request, true);
  await assertCreateQuota("prospects", user.id);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx.insert(prospects).values(inputToInsert(data, user.id)).returning(),
    );
    if (!row) throw new Error("La création du prospect a échoué.");
    return rowToLead(row);
  });
}

export async function updateLeadForRequest(request: Request, data: UpdateLeadInput): Promise<Lead> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .update(prospects)
        .set(patchToUpdate(data.patch))
        .where(and(eq(prospects.userId, user.id), eq(prospects.id, data.id)))
        .returning(),
    );
    return rowToLead(found(row));
  });
}

export async function deleteLeadForRequest(
  request: Request,
  data: LeadId,
): Promise<{ id: string }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .delete(prospects)
        .where(and(eq(prospects.userId, user.id), eq(prospects.id, data.id)))
        .returning({ id: prospects.id }),
    );
    return found(row);
  });
}
