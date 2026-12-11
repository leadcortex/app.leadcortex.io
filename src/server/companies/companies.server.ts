// src/server/companies/companies.server.ts

import { and, desc, eq, isNull, notExists, notInArray, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";

import {
  companyIdSchema,
  companyInputSchema,
  listCompaniesSchema,
  updateCompanySchema,
  type Company,
  type CompanyPage,
  type ListCompaniesInput,
  type ParsedCompanyInput,
} from "../../shared/domain/company";
import { getCurrentUser } from "../auth/session.server";
import { companies, prospects } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { assertCreateQuota } from "../security/create-quota.server";
import { inputToInsert, patchToUpdate, rowToCompany } from "./companies.mapper.server";

export type CompanyId = z.output<typeof companyIdSchema>;
export type UpdateCompanyInput = z.output<typeof updateCompanySchema>;

const NOT_FOUND = "Entreprise introuvable.";

class CompanyNotFound extends Error {
  constructor() {
    super(NOT_FOUND);
  }
}

function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Données d'entreprise invalides.");
  return result.data;
}

export const parseListCompanies = (data: unknown): ListCompaniesInput =>
  parseOrRefuse(listCompaniesSchema, data);
export const parseCompanyId = (data: unknown): CompanyId => parseOrRefuse(companyIdSchema, data);
export const parseCreateCompany = (data: unknown): ParsedCompanyInput =>
  parseOrRefuse(companyInputSchema, data);
export const parseUpdateCompany = (data: unknown): UpdateCompanyInput =>
  parseOrRefuse(updateCompanySchema, data);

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
    if (error instanceof CompanyNotFound) throw new Error(NOT_FOUND);
    const code =
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause
        ? String(error.cause.code)
        : "inconnu";
    const kind = error instanceof Error ? error.constructor.name : typeof error;
    console.error(`Entreprises : échec (${kind}, code ${code}).`);
    throw new Error("L'opération sur les entreprises a échoué.");
  }
}

function found<T>(row: T | undefined): T {
  if (!row) throw new CompanyNotFound();
  return row;
}

export async function listCompaniesForRequest(
  request: Request,
  data: ListCompaniesInput,
): Promise<CompanyPage> {
  const user = await requireUser(request, false);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .select()
        .from(companies)
        .where(eq(companies.userId, user.id))
        .orderBy(desc(companies.createdAt), desc(companies.id))
        .limit(data.limit + 1)
        .offset(data.offset),
    );
    const hasMore = rows.length > data.limit;
    return {
      companies: rows.slice(0, data.limit).map(rowToCompany),
      nextOffset: hasMore ? data.offset + data.limit : null,
    };
  });
}

export async function getCompanyForRequest(request: Request, data: CompanyId): Promise<Company> {
  const user = await requireUser(request, false);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .select()
        .from(companies)
        .where(and(eq(companies.userId, user.id), eq(companies.id, data.id)))
        .limit(1),
    );
    return rowToCompany(found(row));
  });
}

export async function createCompanyForRequest(
  request: Request,
  data: ParsedCompanyInput,
): Promise<Company> {
  const user = await requireUser(request, true);
  await assertCreateQuota("entreprises", user.id);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx.insert(companies).values(inputToInsert(data, user.id)).returning(),
    );
    if (!row) throw new Error("La création de l'entreprise a échoué.");
    return rowToCompany(row);
  });
}

export async function updateCompanyForRequest(
  request: Request,
  data: UpdateCompanyInput,
): Promise<Company> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .update(companies)
        .set(patchToUpdate(data.patch))
        .where(and(eq(companies.userId, user.id), eq(companies.id, data.id)))
        .returning(),
    );
    return rowToCompany(found(row));
  });
}

// Nombre maximal de fiches créées par passage (le suivant reprend le reste).
const SYNC_MAX = 500;
const companyKey = (value: SQL) => sql<string>`lower(btrim(${value}))`;

/**
 * Crée la fiche de chaque entreprise citée par un prospect actif et absente de la base,
 * en une requête (une importation de prospects ne bute pas sur le quota de création).
 * shortcut: pas de contrainte d'unicité sur le nom ; deux passages simultanés peuvent
 * créer un doublon. Ajouter un index unique sur lower(btrim(name)) si cela arrive.
 */
export async function syncCompaniesFromProspectsForRequest(request: Request): Promise<Company[]> {
  const user = await requireUser(request, true);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const filled = (column: SQL) =>
        sql<string>`coalesce(max(nullif(nullif(btrim(${column}), ''), '—')), '')`;
      const missing = await tx
        .select({
          name: sql<string>`min(btrim(${prospects.companyName}))`,
          industry: filled(sql`${prospects.industry}`),
          location: filled(sql`${prospects.location}`),
          logo: sql<string | null>`max(${prospects.companyLogoUrl})`,
        })
        .from(prospects)
        .where(
          and(
            eq(prospects.userId, user.id),
            isNull(prospects.deletedAt),
            notInArray(sql`btrim(coalesce(${prospects.companyName}, ''))`, ["", "—"]),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(companies)
                .where(
                  and(
                    eq(companies.userId, user.id),
                    eq(
                      companyKey(sql`${companies.name}`),
                      companyKey(sql`${prospects.companyName}`),
                    ),
                  ),
                ),
            ),
          ),
        )
        .groupBy(companyKey(sql`${prospects.companyName}`))
        .limit(SYNC_MAX);
      if (missing.length === 0) return [];
      const rows = await tx
        .insert(companies)
        .values(
          missing.map((m) => ({
            userId: user.id,
            name: m.name.slice(0, 200),
            industry: m.industry,
            location: m.location,
            companyLogoUrl: m.logo,
          })),
        )
        .returning();
      return rows.map(rowToCompany);
    }),
  );
}

export async function deleteCompanyForRequest(
  request: Request,
  data: CompanyId,
): Promise<{ id: string }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .delete(companies)
        .where(and(eq(companies.userId, user.id), eq(companies.id, data.id)))
        .returning({ id: companies.id }),
    );
    return found(row);
  });
}
