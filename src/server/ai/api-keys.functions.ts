// src/server/ai/api-keys.functions.ts
//
// Fonctions serveur de gestion des clés API des fournisseurs IA.
//
// Sécurité :
//  - session obligatoire, requêtes de la même origine pour les écritures ;
//  - toutes les requêtes sont filtrées par l'utilisateur connecté ;
//  - la clé est vérifiée par un vrai appel au fournisseur AVANT
//    l'enregistrement, puis chiffrée (AES-256-GCM, liée à l'utilisateur et au
//    fournisseur) ;
//  - le navigateur ne reçoit jamais la clé : seulement ses 4 derniers
//    caractères ;
//  - débit limité (en particulier les vérifications, pour qu'on ne puisse pas
//    se servir de LeadCortex pour tester des clés en masse).

import { createServerFn } from "@tanstack/react-start";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

import { requireUser } from "../auth/require-user.server";
import { AI_PROVIDERS, userApiKeys, type AiProvider } from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import { consumeRateLimit } from "../security/rate-limit.server";
import {
  apiKeyContext,
  decryptSecret,
  encryptSecret,
  isSecretEncryptionConfigured,
} from "../security/secret-crypto.server";
import { verifyProviderKey } from "./provider-verify.server";

export const MAX_LIVE_KEYS = 20;
export const MAX_REVOKED_HISTORY = 10;

export type ApiKeyStatus = "active" | "paused" | "revoked";

export type ApiKeyDto = {
  id: string;
  provider: AiProvider;
  label: string | null;
  last4: string;
  status: ApiKeyStatus;
  createdAt: number;
  lastUsedAt: number | null;
  lastVerifiedAt: number | null;
  revokedAt: number | null;
};

export type ApiKeysSnapshot = { keys: ApiKeyDto[]; encryptionReady: boolean };

export type ApiKeyMutationResult =
  { ok: true; key?: ApiKeyDto; warning?: string } | { ok: false; error: string };

const providerSchema = z.enum(AI_PROVIDERS);
const idSchema = z.string().uuid();
const secretSchema = z
  .string()
  .trim()
  .min(12, "Cette clé semble trop courte. Collez-la en entier.")
  .max(512, "Cette clé est trop longue.")
  .regex(/^[\x21-\x7e]+$/, "La clé contient des caractères inattendus.");
const labelSchema = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((v) => (v ? v : null));

const addSchema = z.object({ provider: providerSchema, apiKey: secretSchema, label: labelSchema });
const replaceSchema = z.object({ id: idSchema, apiKey: secretSchema, label: labelSchema });
const statusSchema = z.object({ id: idSchema, status: z.enum(["active", "paused"]) });
const idOnlySchema = z.object({ id: idSchema });

const selection = {
  id: userApiKeys.id,
  provider: userApiKeys.provider,
  label: userApiKeys.label,
  last4: userApiKeys.last4,
  status: userApiKeys.status,
  createdAt: userApiKeys.createdAt,
  lastUsedAt: userApiKeys.lastUsedAt,
  lastVerifiedAt: userApiKeys.lastVerifiedAt,
  revokedAt: userApiKeys.revokedAt,
};

type Row = {
  id: string;
  provider: AiProvider;
  label: string | null;
  last4: string;
  status: ApiKeyStatus;
  createdAt: Date;
  lastUsedAt: Date | null;
  lastVerifiedAt: Date | null;
  revokedAt: Date | null;
};

function toDto(row: Row): ApiKeyDto {
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    last4: row.last4,
    status: row.status,
    createdAt: row.createdAt.getTime(),
    lastUsedAt: row.lastUsedAt?.getTime() ?? null,
    lastVerifiedAt: row.lastVerifiedAt?.getTime() ?? null,
    revokedAt: row.revokedAt?.getTime() ?? null,
  };
}

function assertEncryptionReady(): void {
  if (!isSecretEncryptionConfigured()) {
    throw new Error(
      "L'enregistrement des clés API n'est pas encore configuré sur ce serveur (API_KEYS_ENCRYPTION_KEY).",
    );
  }
}

async function listFor(userId: string): Promise<ApiKeyDto[]> {
  const rows = await getDatabase()
    .select(selection)
    .from(userApiKeys)
    .where(eq(userApiKeys.userId, userId))
    .orderBy(desc(userApiKeys.createdAt));
  return (rows as Row[]).map(toDto);
}

async function findOwned(userId: string, id: string) {
  const [row] = await getDatabase()
    .select({ ...selection, keyEncrypted: userApiKeys.keyEncrypted })
    .from(userApiKeys)
    .where(and(eq(userApiKeys.id, id), eq(userApiKeys.userId, userId)))
    .limit(1);
  return row as (Row & { keyEncrypted: string | null }) | undefined;
}

/** Garde au plus MAX_REVOKED_HISTORY clés révoquées (les plus récentes). */
async function trimRevokedHistory(userId: string): Promise<void> {
  const db = getDatabase();
  const revoked = await db
    .select({ id: userApiKeys.id })
    .from(userApiKeys)
    .where(and(eq(userApiKeys.userId, userId), eq(userApiKeys.status, "revoked")))
    .orderBy(desc(userApiKeys.revokedAt))
    .offset(MAX_REVOKED_HISTORY);
  if (revoked.length === 0) return;
  await db.delete(userApiKeys).where(
    and(
      eq(userApiKeys.userId, userId),
      inArray(
        userApiKeys.id,
        revoked.map((r) => r.id),
      ),
    ),
  );
}

export const listApiKeys = createServerFn({ method: "GET" }).handler(
  async (): Promise<ApiKeysSnapshot> => {
    const user = await requireUser({ mutation: false });
    consumeRateLimit(`api-keys-list:${user.id}`, 60);
    return { keys: await listFor(user.id), encryptionReady: isSecretEncryptionConfigured() };
  },
);

export const addApiKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => addSchema.parse(data))
  .handler(async ({ data }): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-verify:${user.id}`, 10);
    assertEncryptionReady();

    const db = getDatabase();
    const [{ live } = { live: 0 }] = await db
      .select({ live: count() })
      .from(userApiKeys)
      .where(and(eq(userApiKeys.userId, user.id), ne(userApiKeys.status, "revoked")));
    if (live >= MAX_LIVE_KEYS) {
      return { ok: false, error: `Limite atteinte : ${MAX_LIVE_KEYS} clés actives ou en pause.` };
    }

    const check = await verifyProviderKey(data.provider, data.apiKey);
    if (!check.ok) return { ok: false, error: check.message };

    const now = new Date();
    const [row] = await db
      .insert(userApiKeys)
      .values({
        userId: user.id,
        provider: data.provider,
        label: data.label,
        keyEncrypted: encryptSecret(data.apiKey, apiKeyContext(user.id, data.provider)),
        last4: data.apiKey.slice(-4),
        status: "active",
        lastVerifiedAt: now,
      })
      .returning(selection);
    return { ok: true, key: toDto(row as Row), warning: check.warning };
  });

export const replaceApiKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => replaceSchema.parse(data))
  .handler(async ({ data }): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-verify:${user.id}`, 10);
    assertEncryptionReady();

    const existing = await findOwned(user.id, data.id);
    if (!existing) return { ok: false, error: "Clé introuvable." };

    const check = await verifyProviderKey(existing.provider, data.apiKey);
    if (!check.ok) return { ok: false, error: check.message };

    const now = new Date();
    const [row] = await getDatabase()
      .update(userApiKeys)
      .set({
        label: data.label,
        keyEncrypted: encryptSecret(data.apiKey, apiKeyContext(user.id, existing.provider)),
        last4: data.apiKey.slice(-4),
        status: "active",
        createdAt: now,
        updatedAt: now,
        lastVerifiedAt: now,
        lastUsedAt: null,
        revokedAt: null,
      })
      .where(and(eq(userApiKeys.id, data.id), eq(userApiKeys.userId, user.id)))
      .returning(selection);
    return { ok: true, key: toDto(row as Row), warning: check.warning };
  });

export const setApiKeyStatus = createServerFn({ method: "POST" })
  .validator((data: unknown) => statusSchema.parse(data))
  .handler(async ({ data }): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-write:${user.id}`, 60);
    const [row] = await getDatabase()
      .update(userApiKeys)
      .set({ status: data.status, updatedAt: new Date() })
      .where(
        and(
          eq(userApiKeys.id, data.id),
          eq(userApiKeys.userId, user.id),
          ne(userApiKeys.status, "revoked"),
        ),
      )
      .returning(selection);
    return row ? { ok: true, key: toDto(row as Row) } : { ok: false, error: "Clé introuvable." };
  });

export const testApiKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => idOnlySchema.parse(data))
  .handler(async ({ data }): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-verify:${user.id}`, 10);

    const existing = await findOwned(user.id, data.id);
    if (!existing?.keyEncrypted) return { ok: false, error: "Clé introuvable ou révoquée." };

    let plaintext: string;
    try {
      plaintext = decryptSecret(existing.keyEncrypted, apiKeyContext(user.id, existing.provider));
    } catch {
      return {
        ok: false,
        error:
          "Cette clé ne peut plus être lue (clé de chiffrement du serveur changée). Remplacez-la.",
      };
    }
    const check = await verifyProviderKey(existing.provider, plaintext);
    if (!check.ok) return { ok: false, error: check.message };

    const [row] = await getDatabase()
      .update(userApiKeys)
      .set({ lastVerifiedAt: new Date() })
      .where(and(eq(userApiKeys.id, data.id), eq(userApiKeys.userId, user.id)))
      .returning(selection);
    return { ok: true, key: row ? toDto(row as Row) : undefined, warning: check.warning };
  });

export const revokeApiKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => idOnlySchema.parse(data))
  .handler(async ({ data }): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-write:${user.id}`, 60);
    const now = new Date();
    // Le chiffré est effacé : la clé n'existe plus du tout côté LeadCortex.
    await getDatabase()
      .update(userApiKeys)
      .set({ status: "revoked", keyEncrypted: null, revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(userApiKeys.id, data.id),
          eq(userApiKeys.userId, user.id),
          ne(userApiKeys.status, "revoked"),
        ),
      );
    await trimRevokedHistory(user.id);
    return { ok: true };
  });

export const revokeAllApiKeys = createServerFn({ method: "POST" }).handler(
  async (): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-write:${user.id}`, 60);
    const now = new Date();
    await getDatabase()
      .update(userApiKeys)
      .set({ status: "revoked", keyEncrypted: null, revokedAt: now, updatedAt: now })
      .where(and(eq(userApiKeys.userId, user.id), ne(userApiKeys.status, "revoked")));
    await trimRevokedHistory(user.id);
    return { ok: true };
  },
);

export const forgetApiKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => idOnlySchema.parse(data))
  .handler(async ({ data }): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-write:${user.id}`, 60);
    await getDatabase()
      .delete(userApiKeys)
      .where(and(eq(userApiKeys.id, data.id), eq(userApiKeys.userId, user.id)));
    return { ok: true };
  });

export const clearRevokedApiKeys = createServerFn({ method: "POST" }).handler(
  async (): Promise<ApiKeyMutationResult> => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`api-keys-write:${user.id}`, 60);
    await getDatabase()
      .delete(userApiKeys)
      .where(and(eq(userApiKeys.userId, user.id), eq(userApiKeys.status, "revoked")));
    return { ok: true };
  },
);
