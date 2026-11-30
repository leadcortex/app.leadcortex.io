// src/server/crm/crm.functions.ts
//
// Fonctions serveur du CRM (prospects, entreprises, deals, tâches, séquences).
// Chaque requête est authentifiée et toutes les lectures/écritures sont filtrées
// par l'identifiant de l'utilisateur connecté : un utilisateur ne peut jamais
// lire ni modifier les données d'un autre.

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";

import { getCurrentUser, isSameOriginRequest, type PublicUser } from "../auth/auth.server";
import { crmRecords, users } from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import {
  CRM_KINDS,
  MAX_RECORDS_PER_KIND,
  syncInputSchema,
  type CrmKind,
  type CrmUpsert,
} from "./crm-schemas";

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type CrmRecordDto = { id: string; position: number; data: { [key: string]: JsonValue } };
export type CrmSnapshot = Record<CrmKind, CrmRecordDto[]>;

const DEVELOPMENT_USER_ID = "00000000-0000-4000-8000-000000000001";

// Limiteur simple en mémoire (par instance). Suffisant pour bloquer un client
// qui boucle ; à remplacer par Redis si l'app tourne sur plusieurs instances.
const rateBuckets = new Map<string, { windowStart: number; hits: number }>();
const RATE_WINDOW_MS = 60_000;

function consumeRateLimit(key: string, max: number): void {
  const now = Date.now();
  if (rateBuckets.size > 50_000) {
    for (const [k, b] of rateBuckets) {
      if (now - b.windowStart >= RATE_WINDOW_MS) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_WINDOW_MS) {
    rateBuckets.set(key, { windowStart: now, hits: 1 });
    return;
  }
  bucket.hits += 1;
  if (bucket.hits > max) {
    throw new Error("Trop de requêtes, réessayez dans une minute.");
  }
}

async function requireCrmUser(options: { mutation: boolean }): Promise<PublicUser> {
  const request = getRequest();
  if (options.mutation && !isSameOriginRequest(request)) {
    throw new Error("Origine de requête invalide.");
  }
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");

  // Le compte de test local n'existe pas dans la table users : on le crée à la
  // volée pour respecter la clé étrangère. Jamais en production.
  if (process.env.NODE_ENV === "development" && user.id === DEVELOPMENT_USER_ID) {
    await getDatabase()
      .insert(users)
      .values({ id: user.id, email: user.email, fullName: user.name })
      .onConflictDoNothing();
  }
  return user;
}

export const loadCrmData = createServerFn({ method: "GET" }).handler(
  async (): Promise<CrmSnapshot> => {
    const user = await requireCrmUser({ mutation: false });
    consumeRateLimit(`crm-load:${user.id}`, 30);

    const db = getDatabase();
    const snapshot = Object.fromEntries(CRM_KINDS.map((k) => [k, []])) as unknown as CrmSnapshot;

    await Promise.all(
      CRM_KINDS.map(async (kind) => {
        const rows = await db
          .select({ id: crmRecords.clientId, position: crmRecords.position, data: crmRecords.data })
          .from(crmRecords)
          .where(and(eq(crmRecords.userId, user.id), eq(crmRecords.kind, kind)))
          .orderBy(desc(crmRecords.position), desc(crmRecords.createdAt))
          .limit(MAX_RECORDS_PER_KIND);
        snapshot[kind] = rows as CrmRecordDto[];
      }),
    );

    return snapshot;
  },
);

export const syncCrmChanges = createServerFn({ method: "POST" })
  .validator((data: unknown) => syncInputSchema.parse(data))
  .handler(async ({ data }) => {
    const user = await requireCrmUser({ mutation: true });
    consumeRateLimit(`crm-sync:${user.id}`, 300);

    const db = getDatabase();
    await db.transaction(async (tx) => {
      for (const { kind, id } of data.deletes) {
        await tx
          .delete(crmRecords)
          .where(
            and(
              eq(crmRecords.userId, user.id),
              eq(crmRecords.kind, kind),
              eq(crmRecords.clientId, id),
            ),
          );
      }

      const byKind = new Map<CrmKind, CrmUpsert[]>();
      for (const upsert of data.upserts) {
        const list = byKind.get(upsert.kind) ?? [];
        list.push(upsert);
        byKind.set(upsert.kind, list);
      }

      for (const [kind, upserts] of byKind) {
        const [{ total } = { total: 0 }] = await tx
          .select({ total: count() })
          .from(crmRecords)
          .where(and(eq(crmRecords.userId, user.id), eq(crmRecords.kind, kind)));

        if (total + upserts.length > MAX_RECORDS_PER_KIND) {
          const ids = upserts.map((u) => u.id);
          const existing = await tx
            .select({ id: crmRecords.clientId })
            .from(crmRecords)
            .where(
              and(
                eq(crmRecords.userId, user.id),
                eq(crmRecords.kind, kind),
                inArray(crmRecords.clientId, ids),
              ),
            );
          const existingIds = new Set(existing.map((row) => row.id));
          const created = new Set(ids.filter((id) => !existingIds.has(id))).size;
          if (total + created > MAX_RECORDS_PER_KIND) {
            throw new Error(`Limite atteinte : ${MAX_RECORDS_PER_KIND} éléments maximum.`);
          }
        }

        // Dédoublonne : si le même id apparaît deux fois, la dernière version gagne.
        const latest = new Map(upserts.map((u) => [u.id, u]));
        await tx
          .insert(crmRecords)
          .values(
            [...latest.values()].map((u) => ({
              userId: user.id,
              kind,
              clientId: u.id,
              position: u.position,
              data: u.data as Record<string, unknown>,
            })),
          )
          .onConflictDoUpdate({
            target: [crmRecords.userId, crmRecords.kind, crmRecords.clientId],
            set: {
              position: sql`excluded.position`,
              data: sql`excluded.data`,
              updatedAt: sql`now()`,
            },
          });
      }
    });

    return { ok: true as const };
  });
