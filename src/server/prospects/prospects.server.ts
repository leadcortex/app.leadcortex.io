// src/server/prospects/prospects.server.ts

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";

import {
  LEAD_TOTAL_MAX,
  bulkUpdateLeadsSchema,
  importLeadsSchema,
  leadIdSchema,
  leadIdsSchema,
  leadInputSchema,
  listLeadsSchema,
  updateLeadSchema,
  type ImportLeadsResult,
  type Lead,
  type LeadPage,
  type ListLeadsInput,
  type ParsedLeadInput,
} from "../../shared/domain/lead";
import { getCurrentUser } from "../auth/session.server";
import { prospects } from "../db/auth-schema";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { assertCreateQuota } from "../security/create-quota.server";
import { inputToInsert, patchToUpdate, rowToLead } from "./prospects.mapper.server";

export type LeadId = z.output<typeof leadIdSchema>;
export type LeadIds = z.output<typeof leadIdsSchema>;
export type UpdateLeadInput = z.output<typeof updateLeadSchema>;
export type BulkUpdateLeadsInput = z.output<typeof bulkUpdateLeadsSchema>;
export type ImportLeadsInput = z.output<typeof importLeadsSchema>;

const NOT_FOUND = "Prospect introuvable.";
const TOO_MANY = `Limite de ${LEAD_TOTAL_MAX.toLocaleString("fr-FR")} prospects atteinte.`;

class LeadNotFound extends Error {
  constructor() {
    super(NOT_FOUND);
  }
}

// Erreur dont le message peut être montré tel quel à l'utilisateur.
export class PublicError extends Error {}

export function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Données de prospect invalides.");
  return result.data;
}

export const parseListLeads = (data: unknown): ListLeadsInput =>
  parseOrRefuse(listLeadsSchema, data);
export const parseLeadId = (data: unknown): LeadId => parseOrRefuse(leadIdSchema, data);
export const parseLeadIds = (data: unknown): LeadIds => parseOrRefuse(leadIdsSchema, data);
export const parseCreateLead = (data: unknown): ParsedLeadInput =>
  parseOrRefuse(leadInputSchema, data);
export const parseUpdateLead = (data: unknown): UpdateLeadInput =>
  parseOrRefuse(updateLeadSchema, data);
export const parseBulkUpdateLeads = (data: unknown): BulkUpdateLeadsInput =>
  parseOrRefuse(bulkUpdateLeadsSchema, data);
export const parseImportLeads = (data: unknown): ImportLeadsInput =>
  parseOrRefuse(importLeadsSchema, data);

export async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

export async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof LeadNotFound) throw new Error(NOT_FOUND);
    if (error instanceof PublicError) throw new Error(error.message);
    const code =
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause
        ? String(error.cause.code)
        : "inconnu";
    const kind = error instanceof Error ? error.constructor.name : typeof error;
    // Ni données, ni message SQL dans le journal : seulement la nature de l'erreur.
    console.error(`Prospects : échec (${kind}, code ${code}).`);
    throw new Error("L'opération sur les prospects a échoué.");
  }
}

export function found<T>(row: T | undefined): T {
  if (!row) throw new LeadNotFound();
  return row;
}

const own = (userId: string) => eq(prospects.userId, userId);
const alive = isNull(prospects.deletedAt);

async function assertRoomFor(tx: UserTransaction, userId: string, extra: number): Promise<void> {
  const [row] = await tx.select({ total: count() }).from(prospects).where(own(userId));
  if ((row?.total ?? 0) + extra > LEAD_TOTAL_MAX) throw new PublicError(TOO_MANY);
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
        .where(and(own(user.id), data.trash ? isNotNull(prospects.deletedAt) : alive))
        // asc place les null (jamais rangés) à la fin : comportement par défaut de Postgres.
        .orderBy(asc(prospects.position), desc(prospects.createdAt), desc(prospects.id))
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
        .where(and(own(user.id), eq(prospects.id, data.id), alive))
        .limit(1),
    );
    return rowToLead(found(row));
  });
}

export async function createLeadForRequest(request: Request, data: ParsedLeadInput): Promise<Lead> {
  const user = await requireUser(request, true);
  await assertCreateQuota("prospects", user.id);
  return guarded(async () => {
    const [row] = await withUser(user.id, async (tx) => {
      await assertRoomFor(tx, user.id, 1);
      return tx.insert(prospects).values(inputToInsert(data, user.id)).returning();
    });
    if (!row) throw new Error("La création du prospect a échoué.");
    return rowToLead(row);
  });
}

const normalizeKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

/** Clé de doublon : l'e-mail, sinon le couple nom + entreprise. */
export function duplicateKey(lead: { email?: string | null; name: string; company?: string }) {
  if (lead.email) return `e:${normalizeKey(lead.email)}`;
  return `n:${normalizeKey(lead.name)}|${normalizeKey(lead.company ?? "")}`;
}

export async function importLeadsForRequest(
  request: Request,
  data: ImportLeadsInput,
): Promise<ImportLeadsResult> {
  const user = await requireUser(request, true);
  await assertCreateQuota("imports-prospects", user.id);
  return guarded(async () =>
    withUser(user.id, async (tx) => {
      const emails = data.leads.flatMap((lead) => (lead.email ? [lead.email.toLowerCase()] : []));
      const names = data.leads.map((lead) => normalizeKey(lead.name));
      // Doublons : y compris dans la corbeille, pour ne pas recréer un prospect retiré.
      const existing = await tx
        .select({ email: prospects.email, name: prospects.name, company: prospects.companyName })
        .from(prospects)
        .where(
          and(
            own(user.id),
            or(
              emails.length ? inArray(prospects.email, emails) : undefined,
              inArray(sql`lower(${prospects.name})`, names),
            ),
          ),
        );
      const seen = new Set(
        existing.map((row) =>
          duplicateKey({ email: row.email, name: row.name, company: row.company ?? "" }),
        ),
      );
      const fresh = data.leads.filter((lead) => {
        const key = duplicateKey(lead);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (fresh.length === 0) return { created: [], duplicates: data.leads.length };
      await assertRoomFor(tx, user.id, fresh.length);
      const rows = await tx
        .insert(prospects)
        .values(fresh.map((lead) => inputToInsert(lead, user.id)))
        .returning();
      return { created: rows.map(rowToLead), duplicates: data.leads.length - fresh.length };
    }),
  );
}

export async function updateLeadForRequest(request: Request, data: UpdateLeadInput): Promise<Lead> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .update(prospects)
        .set(patchToUpdate(data.patch))
        .where(and(own(user.id), eq(prospects.id, data.id), alive))
        .returning(),
    );
    return rowToLead(found(row));
  });
}

export async function bulkUpdateLeadsForRequest(
  request: Request,
  data: BulkUpdateLeadsInput,
): Promise<{ ids: string[] }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .update(prospects)
        .set(patchToUpdate(data.patch))
        .where(and(own(user.id), inArray(prospects.id, data.ids), alive))
        .returning({ id: prospects.id }),
    );
    return { ids: rows.map((row) => row.id) };
  });
}

/** Met à la corbeille (restaurable). */
export async function trashLeadsForRequest(
  request: Request,
  data: LeadIds,
): Promise<{ ids: string[] }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .update(prospects)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(own(user.id), inArray(prospects.id, data.ids), alive))
        .returning({ id: prospects.id }),
    );
    return { ids: rows.map((row) => row.id) };
  });
}

export async function restoreLeadsForRequest(request: Request, data: LeadIds): Promise<Lead[]> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .update(prospects)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(and(own(user.id), inArray(prospects.id, data.ids), isNotNull(prospects.deletedAt)))
        .returning(),
    );
    return rows.map(rowToLead);
  });
}

/** Suppression définitive, seulement depuis la corbeille (droit à l'effacement). */
export async function purgeLeadsForRequest(
  request: Request,
  data: LeadIds,
): Promise<{ ids: string[] }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .delete(prospects)
        .where(and(own(user.id), inArray(prospects.id, data.ids), isNotNull(prospects.deletedAt)))
        .returning({ id: prospects.id }),
    );
    return { ids: rows.map((row) => row.id) };
  });
}

/** Ancienne API : met un prospect à la corbeille. */
export async function deleteLeadForRequest(
  request: Request,
  data: LeadId,
): Promise<{ id: string }> {
  const { ids } = await trashLeadsForRequest(request, { ids: [data.id] });
  return found(ids[0] ? { id: ids[0] } : undefined);
}
