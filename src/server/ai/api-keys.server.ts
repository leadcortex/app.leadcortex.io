// src/server/ai/api-keys.server.ts
//
// Accès serveur aux clés API des utilisateurs. SEUL ce module déchiffre une
// clé, et uniquement pour appeler le fournisseur depuis le serveur. Une clé en
// clair ne doit jamais être renvoyée au navigateur, journalisée ou stockée.

import { and, desc, eq } from "drizzle-orm";

import { userApiKeys, type AiProvider } from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import {
  apiKeyContext,
  decryptSecret,
  encryptSecret,
  needsReEncryption,
} from "../security/secret-crypto.server";

/**
 * Renvoie la clé active la plus récente de l'utilisateur pour ce fournisseur,
 * ou null. Met à jour la date de dernière utilisation et ré-chiffre la clé si
 * une rotation de la clé maîtresse est en cours.
 */
export async function getActiveProviderKey(
  userId: string,
  provider: AiProvider,
): Promise<string | null> {
  const db = getDatabase();
  const [row] = await db
    .select({ id: userApiKeys.id, keyEncrypted: userApiKeys.keyEncrypted })
    .from(userApiKeys)
    .where(
      and(
        eq(userApiKeys.userId, userId),
        eq(userApiKeys.provider, provider),
        eq(userApiKeys.status, "active"),
      ),
    )
    .orderBy(desc(userApiKeys.createdAt))
    .limit(1);
  if (!row?.keyEncrypted) return null;

  const context = apiKeyContext(userId, provider);
  const plaintext = decryptSecret(row.keyEncrypted, context);
  await db
    .update(userApiKeys)
    .set({
      lastUsedAt: new Date(),
      ...(needsReEncryption(row.keyEncrypted)
        ? { keyEncrypted: encryptSecret(plaintext, context) }
        : {}),
    })
    .where(and(eq(userApiKeys.id, row.id), eq(userApiKeys.userId, userId)));
  return plaintext;
}
