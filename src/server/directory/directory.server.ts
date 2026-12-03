// src/server/directory/directory.server.ts
//
// Annuaire partagé rempli à la demande : une recherche interroge d'abord la base
// LeadCortex, puis les registres publics ; les fiches d'entreprise trouvées y
// sont enregistrées pour les recherches suivantes de tous les clients.

import { and, eq, isNull, like, or, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";

import {
  directoryUseSchema,
  normalizeCompanyName,
  searchDirectorySchema,
  type CompanyResult,
  type DirectorySource,
  type DirectoryUseInput,
  type SearchDirectoryInput,
} from "../../shared/domain/directory";
import { getCurrentUser } from "../auth/session.server";
import { companyDirectory } from "../db/auth-schema";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import {
  getRateLimitStorage,
  type BetterAuthRateLimitStorage,
} from "../security/rate-limit.server";
import { searchSources, type SourceCompany } from "./directory-sources.server";

type DirectoryRow = typeof companyDirectory.$inferSelect;
type Fetcher = typeof fetch;

export const SEARCH_QUOTA_RULE = { window: 60, max: 90 } as const;
export const USE_QUOTA_RULE = { window: 60, max: 60 } as const;
const LIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const LIVE_CACHE_MAX = 500;

const liveCache = new Map<string, { value: SourceCompany[]; expiresAt: number }>();

/** Pour les tests. */
export function resetDirectoryCache(): void {
  liveCache.clear();
}

function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Recherche invalide.");
  return result.data;
}

export const parseSearchDirectory = (data: unknown): SearchDirectoryInput =>
  parseOrRefuse(searchDirectorySchema, data);
export const parseDirectoryUse = (data: unknown): DirectoryUseInput =>
  parseOrRefuse(directoryUseSchema, data);

async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

async function assertQuota(
  storage: BetterAuthRateLimitStorage,
  key: string,
  rule: { window: number; max: number },
) {
  const result = await storage.consume(key, rule);
  if (result.allowed) return;
  throw new Error(`Trop de recherches. Réessayez dans ${result.retryAfter ?? rule.window} s.`);
}

/** « 552100554 » → SIRENE ; « SEC:320193 » → SEC ; « GLEIF:… » → GLEIF. */
export function splitResultId(id: string): { source: DirectorySource; sourceId: string } | null {
  if (/^\d{9}$/.test(id)) return { source: "SIRENE", sourceId: id };
  const match = /^(SEC|GLEIF):([A-Z0-9]{1,20})$/.exec(id);
  if (!match) return null;
  return { source: match[1] as DirectorySource, sourceId: match[2] as string };
}

function resultId(source: string, sourceId: string): string {
  return source === "SIRENE" ? sourceId : `${source}:${sourceId}`;
}

export function rowToResult(row: DirectoryRow): CompanyResult {
  const location =
    row.country === "FR"
      ? row.city && row.postalCode
        ? `${row.city} (${row.postalCode})`
        : row.city || row.postalCode || "—"
      : [row.city, row.region || row.country].filter(Boolean).join(", ") || "—";
  return {
    id: resultId(row.source, row.sourceId),
    name: row.name,
    domain: row.domain,
    industry: row.industry || "—",
    industryCode: row.industryCode,
    location,
    city: row.city,
    countryCode: row.country,
    employees: row.employees,
    size: row.size || "—",
    category: row.category || "—",
    active: row.active,
    createdAt: row.foundedOn,
    source: row.source as DirectorySource,
    sourceUrl: row.sourceUrl,
  };
}

function toPublic(company: SourceCompany): CompanyResult {
  const { postalCode: _p, region: _r, storable: _s, ...result } = company;
  return result;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function searchLocal(
  tx: UserTransaction,
  input: SearchDirectoryInput,
): Promise<DirectoryRow[]> {
  const needle = normalizeCompanyName(input.query);
  if (needle.length < 2) return [];
  const conditions: SQL[] = [
    eq(companyDirectory.hidden, false),
    like(companyDirectory.searchName, `%${escapeLike(needle)}%`),
  ];
  if (input.country !== "ALL") conditions.push(eq(companyDirectory.country, input.country));
  return tx
    .select()
    .from(companyDirectory)
    .where(and(...conditions))
    .orderBy(
      sql`(${companyDirectory.searchName} like ${`${escapeLike(needle)}%`}) desc`,
      sql`${companyDirectory.useCount} desc`,
      companyDirectory.name,
    )
    .limit(input.limit);
}

async function searchLive(input: SearchDirectoryInput, fetcher: Fetcher): Promise<SourceCompany[]> {
  const key = `${input.country}::${input.limit}::${normalizeCompanyName(input.query)}`;
  const cached = liveCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = await searchSources(input.query, input.country, input.limit, fetcher);
  if (value.length > 0) {
    if (liveCache.size >= LIVE_CACHE_MAX) liveCache.clear();
    liveCache.set(key, { value, expiresAt: Date.now() + LIVE_CACHE_TTL_MS });
  }
  return value;
}

/** Enregistre les fiches d'entreprise (jamais les personnes physiques). */
export async function storeCompanies(tx: UserTransaction, found: SourceCompany[]): Promise<number> {
  const rows = found.flatMap((company) => {
    const key = company.storable ? splitResultId(company.id) : null;
    if (!key) return [];
    return [
      {
        source: key.source,
        sourceId: key.sourceId,
        country: company.countryCode.slice(0, 2),
        name: company.name.slice(0, 300),
        searchName: normalizeCompanyName(company.name).slice(0, 300),
        domain: company.domain,
        domainOrigin: company.domain ? "source" : null,
        industry: company.industry === "—" ? "" : company.industry.slice(0, 200),
        industryCode: company.industryCode.slice(0, 16),
        city: company.city.slice(0, 120),
        postalCode: company.postalCode.slice(0, 16),
        region: company.region.slice(0, 64),
        employees: company.employees,
        size: company.size === "—" ? "" : company.size.slice(0, 32),
        category: company.category === "—" ? "" : company.category.slice(0, 64),
        active: company.active,
        foundedOn: company.createdAt?.slice(0, 10) ?? null,
        sourceUrl: company.sourceUrl,
        fetchedAt: new Date(),
        updatedAt: new Date(),
      },
    ];
  });
  const unique = Array.from(new Map(rows.map((r) => [`${r.source}:${r.sourceId}`, r])).values());
  if (unique.length === 0) return 0;
  await tx
    .insert(companyDirectory)
    .values(unique)
    .onConflictDoUpdate({
      target: [companyDirectory.source, companyDirectory.sourceId],
      set: {
        country: sql`excluded.country`,
        name: sql`excluded.name`,
        searchName: sql`excluded.search_name`,
        // Un site déjà connu (venant d'un registre ou d'un client) est conservé.
        domain: sql`coalesce(${companyDirectory.domain}, excluded.domain)`,
        domainOrigin: sql`coalesce(${companyDirectory.domainOrigin}, excluded.domain_origin)`,
        industry: sql`excluded.industry`,
        industryCode: sql`excluded.industry_code`,
        city: sql`excluded.city`,
        postalCode: sql`excluded.postal_code`,
        region: sql`excluded.region`,
        employees: sql`excluded.employees`,
        size: sql`excluded.size`,
        category: sql`excluded.category`,
        active: sql`excluded.active`,
        foundedOn: sql`excluded.founded_on`,
        sourceUrl: sql`excluded.source_url`,
        fetchedAt: sql`excluded.fetched_at`,
        updatedAt: sql`excluded.updated_at`,
      },
    });
  return unique.length;
}

async function knownState(
  tx: UserTransaction,
  found: SourceCompany[],
): Promise<Map<string, DirectoryRow>> {
  const keys = found.flatMap((c) => splitResultId(c.id) ?? []);
  if (keys.length === 0) return new Map();
  const rows = await tx
    .select()
    .from(companyDirectory)
    .where(
      or(
        ...keys.map((k) =>
          and(eq(companyDirectory.source, k.source), eq(companyDirectory.sourceId, k.sourceId)),
        ),
      ),
    );
  return new Map(rows.map((row) => [resultId(row.source, row.sourceId), row]));
}

export async function searchDirectory(
  userId: string,
  input: SearchDirectoryInput,
  fetcher: Fetcher = fetch,
): Promise<CompanyResult[]> {
  const [localResult, liveResult] = await Promise.allSettled([
    withUser(userId, (tx) => searchLocal(tx, input)),
    searchLive(input, fetcher),
  ]);
  if (localResult.status === "rejected") console.error("[annuaire] Lecture de la base impossible.");
  const local = localResult.status === "fulfilled" ? localResult.value : [];
  const live = liveResult.status === "fulfilled" ? liveResult.value : [];

  let known = new Map<string, DirectoryRow>();
  try {
    known = await withUser(userId, async (tx) => {
      await storeCompanies(tx, live);
      return knownState(tx, live);
    });
  } catch {
    console.error("[annuaire] Enregistrement des fiches impossible.");
  }

  const merged = new Map<string, CompanyResult>();
  for (const company of live) {
    const row = known.get(company.id);
    if (row?.hidden) continue; // fiche retirée à la demande de l'entreprise
    const result = toPublic(company);
    merged.set(
      result.id,
      row?.domain && !result.domain ? { ...result, domain: row.domain } : result,
    );
  }
  for (const row of local) {
    const result = rowToResult(row);
    if (!merged.has(result.id)) merged.set(result.id, result);
  }
  return Array.from(merged.values()).slice(0, input.limit);
}

export async function searchDirectoryForRequest(
  request: Request,
  input: SearchDirectoryInput,
  storage: BetterAuthRateLimitStorage = getRateLimitStorage(),
): Promise<CompanyResult[]> {
  const user = await requireUser(request, false);
  await assertQuota(storage, `annuaire:recherche:${user.id}`, SEARCH_QUOTA_RULE);
  return searchDirectory(user.id, input);
}

/**
 * Un client a utilisé une fiche (ajout à sa base) : on compte l'usage, et un
 * site web qu'il a saisi complète la fiche si elle n'en a pas encore.
 */
export async function recordDirectoryUseForRequest(
  request: Request,
  input: DirectoryUseInput,
  storage: BetterAuthRateLimitStorage = getRateLimitStorage(),
): Promise<{ ok: true }> {
  const user = await requireUser(request, true);
  await assertQuota(storage, `annuaire:usage:${user.id}`, USE_QUOTA_RULE);
  const key = splitResultId(input.id);
  if (!key) return { ok: true };
  const match = and(
    eq(companyDirectory.source, key.source),
    eq(companyDirectory.sourceId, key.sourceId),
  );
  try {
    await withUser(user.id, async (tx) => {
      await tx
        .update(companyDirectory)
        .set({ useCount: sql`${companyDirectory.useCount} + 1` })
        .where(match);
      if (input.domain) {
        await tx
          .update(companyDirectory)
          .set({ domain: input.domain.toLowerCase(), domainOrigin: "user", updatedAt: new Date() })
          .where(and(match, isNull(companyDirectory.domain)));
      }
    });
  } catch {
    console.error("[annuaire] Comptage d'usage impossible.");
  }
  return { ok: true };
}
