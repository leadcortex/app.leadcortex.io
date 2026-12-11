// src/server/why-now/why-now.server.ts

import { and, count, desc, eq, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";

import {
  companyNameSchema,
  setCompanySirenSchema,
  type CompanySignals,
  type SirenCandidate,
  type WhyNowCompany,
} from "../../shared/domain/why-now";
import { companySirens, prospects } from "../db/auth-schema";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { PublicError, guarded, parseOrRefuse, requireUser } from "../prospects/prospects.server";
import { getRateLimitStorage } from "../security/rate-limit.server";
import {
  SourceBusy,
  SourceFailed,
  cachedCandidate,
  fetchCompanySignals,
  searchCandidates,
} from "./why-now-sources.server";

export type CompanyNameInput = z.output<typeof companyNameSchema>;
export type SetCompanySirenInput = z.output<typeof setCompanySirenSchema>;

export const parseCompanyName = (data: unknown) => parseOrRefuse(companyNameSchema, data);
export const parseSetCompanySiren = (data: unknown) => parseOrRefuse(setCompanySirenSchema, data);

const COMPANY_PAGE = 100;
const IDS_PER_COMPANY = 50;
// Appels vers les sources publiques (hors cache) par utilisateur.
export const LOOKUP_RULE = { window: 60, max: 30 } as const;

// Même normalisation partout, faite par Postgres.
const keyOf = (value: SQL | string) => sql<string>`lower(btrim(${value}))`;
const prospectKey = keyOf(sql`${prospects.companyName}`);

async function assertLookupQuota(userId: string): Promise<void> {
  const result = await getRateLimitStorage().consume(`signaux:${userId}`, LOOKUP_RULE);
  if (!result.allowed) {
    throw new PublicError(
      `Trop de recherches. Réessayez dans ${result.retryAfter ?? LOOKUP_RULE.window} s.`,
    );
  }
}

async function upstream<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SourceBusy)
      throw new PublicError("Le service public est saturé. Réessayez dans une minute.");
    if (error instanceof SourceFailed)
      throw new PublicError("Le service public ne répond pas. Réessayez plus tard.");
    throw error;
  }
}

/** Le nom doit être celui d'une entreprise d'un prospect actif de l'utilisateur. */
async function assertOwnCompany(tx: UserTransaction, userId: string, name: string) {
  const [row] = await tx
    .select({ id: prospects.id })
    .from(prospects)
    .where(
      and(eq(prospects.userId, userId), isNull(prospects.deletedAt), eq(prospectKey, keyOf(name))),
    )
    .limit(1);
  if (!row) throw new PublicError("Entreprise introuvable dans vos prospects.");
}

export async function listCompaniesForRequest(request: Request): Promise<WhyNowCompany[]> {
  const user = await requireUser(request, false);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const rows = await tx
        .select({
          key: prospectKey,
          name: sql<string>`min(btrim(${prospects.companyName}))`,
          ids: sql<
            string[]
          >`(array_agg(${prospects.id} order by ${prospects.createdAt} desc))[1:${sql.raw(String(IDS_PER_COMPANY))}]`,
          total: count(),
        })
        .from(prospects)
        .where(
          and(
            eq(prospects.userId, user.id),
            isNull(prospects.deletedAt),
            ne(sql`btrim(coalesce(${prospects.companyName}, ''))`, ""),
          ),
        )
        .groupBy(prospectKey)
        .orderBy(desc(count()), prospectKey)
        .limit(COMPANY_PAGE);
      const matches = await tx
        .select({ key: companySirens.companyKey, siren: companySirens.siren })
        .from(companySirens)
        .where(eq(companySirens.userId, user.id));
      const byKey = new Map(matches.map((m) => [m.key, m.siren]));
      return rows.map((row) => {
        const siren = byKey.get(row.key);
        return {
          name: row.name,
          prospectIds: row.ids,
          siren: siren ?? null,
          status: siren ? "confirmed" : siren === null ? "none" : "unmatched",
        } satisfies WhyNowCompany;
      });
    }),
  );
}

export async function searchSirenForRequest(
  request: Request,
  data: CompanyNameInput,
): Promise<SirenCandidate[]> {
  // Origine contrôlée aussi en lecture : l'appel consomme le quota des services publics.
  const user = await requireUser(request, true);
  return guarded(async () => {
    await withUser(user.id, (tx) => assertOwnCompany(tx, user.id, data.companyName));
    return upstream(() => searchCandidates(data.companyName, () => assertLookupQuota(user.id)));
  });
}

export async function setSirenForRequest(
  request: Request,
  data: SetCompanySirenInput,
): Promise<{ siren: string | null; size: string | null; sector: string | null; enriched: number }> {
  const user = await requireUser(request, true);
  const found = data.siren ? cachedCandidate(data.companyName, data.siren) : undefined;
  return guarded(() =>
    withUser(user.id, async (tx) => {
      await assertOwnCompany(tx, user.id, data.companyName);
      await tx
        .insert(companySirens)
        .values({ userId: user.id, companyKey: keyOf(data.companyName), siren: data.siren })
        .onConflictDoUpdate({
          target: [companySirens.userId, companySirens.companyKey],
          set: { siren: data.siren, updatedAt: new Date() },
        });
      let enriched = 0;
      if (found && (found.size || found.sector)) {
        // Le registre complète sans écraser : les valeurs déjà présentes gagnent (à droite de ||).
        const fresh = sql`jsonb_strip_nulls(jsonb_build_object('companySize', ${found.size}::text, 'sector', ${found.sector}::text))`;
        const rows = await tx
          .update(prospects)
          .set({
            enrichmentData: sql`${fresh} || coalesce(${prospects.enrichmentData}, '{}'::jsonb)`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(prospects.userId, user.id),
              isNull(prospects.deletedAt),
              eq(prospectKey, keyOf(data.companyName)),
            ),
          )
          .returning({ id: prospects.id });
        enriched = rows.length;
      }
      return {
        siren: data.siren,
        size: found?.size ?? null,
        sector: found?.sector ?? null,
        enriched,
      };
    }),
  );
}

/** Signaux d'une entreprise dont le SIREN a été confirmé ; null sinon (aucun appel externe). */
export async function getSignalsForRequest(
  request: Request,
  data: CompanyNameInput,
): Promise<CompanySignals | null> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [match] = await withUser(user.id, (tx) =>
      tx
        .select({ siren: companySirens.siren })
        .from(companySirens)
        .where(
          and(
            eq(companySirens.userId, user.id),
            eq(companySirens.companyKey, keyOf(data.companyName)),
          ),
        )
        .limit(1),
    );
    if (!match?.siren) return null;
    const siren = match.siren;
    return upstream(() => fetchCompanySignals(siren, () => assertLookupQuota(user.id)));
  });
}
