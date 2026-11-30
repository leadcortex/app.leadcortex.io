// src/server/account/account-deletion.server.ts
//
// Suppression définitive du compte de l'utilisateur connecté (DELETE /api/me).
//
// Sécurité :
//  - requête de la même origine uniquement (protection CSRF) ;
//  - session valide obligatoire ; on ne peut supprimer que son propre compte ;
//  - confirmation explicite dans le corps JSON ({ "confirmation": "SUPPRIMER" }) ;
//  - limite de débit par utilisateur.
//
// Données supprimées, dans une seule transaction : comptes Gmail (jetons
// chiffrés), données CRM, prospects, clés API IA (chiffrées), préférences,
// sessions, identités et comptes de
// connexion, puis la ligne `users`. Les clés étrangères sont aussi en
// ON DELETE CASCADE ; la suppression explicite garantit le résultat même si
// une table était ajoutée plus tard sans cascade.
//
// Les jetons Google (Gmail) sont déchiffrés avant la suppression puis révoqués
// auprès de Google après coup. La révocation est « au mieux » : si Google ne
// répond pas, les données sont tout de même supprimées et la réponse le signale
// pour que l'utilisateur puisse retirer l'accès depuis son compte Google.

import { eq } from "drizzle-orm";

import {
  authAccounts,
  authIdentities,
  authSessions,
  crmRecords,
  mailAccounts,
  prospects,
  sessions,
  userApiKeys,
  userSettings,
  users,
} from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import {
  expiredCookie,
  getCurrentUser,
  isSameOriginRequest,
  responseWithCookies,
} from "../auth/auth.server";
import { decryptToken } from "../mail/token-crypto.server";

export const ACCOUNT_DELETION_CONFIRMATION = "SUPPRIMER";

const SESSION_COOKIE = "lc_session";
const BETTER_AUTH_COOKIES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
  "better-auth.session_data",
  "__Secure-better-auth.session_data",
];
const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const REVOKE_TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 1_024;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 5;
const rateBuckets = new Map<string, { windowStart: number; hits: number }>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  if (rateBuckets.size > 10_000) {
    for (const [k, b] of rateBuckets) {
      if (now - b.windowStart >= RATE_WINDOW_MS) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= RATE_WINDOW_MS) {
    rateBuckets.set(key, { windowStart: now, hits: 1 });
    return false;
  }
  bucket.hits += 1;
  return bucket.hits > RATE_MAX;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function readSmallBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  const text = await request.text();
  return Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES ? null : text;
}

export function isValidDeletionConfirmation(body: unknown): boolean {
  return (
    !!body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    (body as Record<string, unknown>).confirmation === ACCOUNT_DELETION_CONFIRMATION
  );
}

export type GoogleTokenRevoker = (token: string) => Promise<boolean>;

async function revokeGoogleToken(token: string): Promise<boolean> {
  try {
    const response = await fetch(GOOGLE_REVOKE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(REVOKE_TIMEOUT_MS),
    });
    // 400 invalid_token : le jeton est déjà expiré ou révoqué, rien à faire.
    return response.ok || response.status === 400;
  } catch {
    return false;
  }
}

/** Révoque chaque jeton ; renvoie le nombre de révocations qui ont échoué. */
export async function revokeAllTokens(
  tokens: string[],
  revoke: GoogleTokenRevoker = revokeGoogleToken,
): Promise<number> {
  const unique = [...new Set(tokens.filter((t) => t.length > 0))];
  const results = await Promise.all(unique.map((t) => revoke(t).catch(() => false)));
  return results.filter((ok) => !ok).length;
}

async function collectGoogleTokens(userId: string): Promise<string[]> {
  const db = getDatabase();
  const tokens: string[] = [];

  const mail = await db
    .select({
      access: mailAccounts.accessTokenEncrypted,
      refresh: mailAccounts.refreshTokenEncrypted,
    })
    .from(mailAccounts)
    .where(eq(mailAccounts.userId, userId));
  for (const row of mail) {
    // Révoquer le refresh token suffit (il invalide aussi les access tokens) ;
    // à défaut, on révoque l'access token.
    const encrypted = row.refresh ?? row.access;
    if (!encrypted) continue;
    try {
      tokens.push(decryptToken(encrypted));
    } catch {
      // Jeton illisible (clé changée…) : impossible à révoquer, on supprime quand même.
    }
  }

  // Comptes Better Auth (désactivé par défaut) : jetons Google éventuels.
  const accounts = await db
    .select({
      providerId: authAccounts.providerId,
      access: authAccounts.accessToken,
      refresh: authAccounts.refreshToken,
    })
    .from(authAccounts)
    .where(eq(authAccounts.userId, userId));
  for (const row of accounts) {
    if (row.providerId !== "google") continue;
    const token = row.refresh ?? row.access;
    if (token) tokens.push(token);
  }

  return tokens;
}

async function deleteUserData(userId: string): Promise<boolean> {
  return getDatabase().transaction(async (tx) => {
    await tx.delete(mailAccounts).where(eq(mailAccounts.userId, userId));
    await tx.delete(crmRecords).where(eq(crmRecords.userId, userId));
    await tx.delete(prospects).where(eq(prospects.userId, userId));
    await tx.delete(userApiKeys).where(eq(userApiKeys.userId, userId));
    await tx.delete(userSettings).where(eq(userSettings.userId, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(authSessions).where(eq(authSessions.userId, userId));
    await tx.delete(authAccounts).where(eq(authAccounts.userId, userId));
    await tx.delete(authIdentities).where(eq(authIdentities.userId, userId));
    const deleted = await tx
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return deleted.length > 0;
  });
}

function clearedSessionCookies(): string[] {
  return [SESSION_COOKIE, ...BETTER_AUTH_COOKIES].map((name) =>
    name.startsWith("__Secure-")
      ? `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
      : expiredCookie(name),
  );
}

export async function deleteCurrentAccount(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json({ error: "Origine de requête invalide." }, 403);
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return json({ error: "Le corps doit être au format JSON." }, 415);
  }

  const user = await getCurrentUser(request);
  if (!user) return json({ error: "Authentification requise." }, 401);

  if (rateLimited(`account-delete:${user.id}`)) {
    return json({ error: "Trop de tentatives, réessayez dans une minute." }, 429);
  }

  const raw = await readSmallBody(request);
  if (raw === null) return json({ error: "La requête est trop volumineuse." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Le corps JSON est invalide." }, 400);
  }
  if (!isValidDeletionConfirmation(body)) {
    return json(
      { error: `Confirmation manquante : tapez « ${ACCOUNT_DELETION_CONFIRMATION} ».` },
      422,
    );
  }

  let tokens: string[];
  try {
    tokens = await collectGoogleTokens(user.id);
    await deleteUserData(user.id);
  } catch (error) {
    console.error(
      "Account deletion failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return json({ error: "La suppression a échoué. Aucune donnée n’a été supprimée." }, 500);
  }

  const revocationFailures = await revokeAllTokens(tokens);
  if (revocationFailures > 0) {
    console.warn("Account deleted; Google token revocation failed", revocationFailures);
  }

  return responseWithCookies(
    json({ ok: true, googleAccessRevoked: revocationFailures === 0 }),
    clearedSessionCookies(),
  );
}
