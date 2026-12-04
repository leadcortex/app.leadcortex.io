// src/server/mail/gmail.server.ts

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";

import { mailAccounts } from "../db/auth-schema";
import { googleOAuthConfiguration } from "../auth/google-config.server";
import { getCurrentUser } from "../auth/session.server";
import {
  appUrl,
  cookie,
  expiredCookie,
  isSameOriginRequest,
  readCookie,
  responseWithCookies,
} from "../http/web.server";
import { withUser } from "../db/with-user.server";
import { assertTokenEncryptionKey, decryptToken, encryptToken } from "./token-crypto.server";
import { CONTACT_SCOPES } from "./mail-people.server";
import { handleMailboxRequest } from "./gmail-mailbox.server";

const GMAIL_OAUTH_COOKIE = "lc_gmail_oauth_tx";
const GMAIL_OAUTH_TTL_SECONDS = 60 * 10;
// gmail.modify couvre la lecture, le classement, les brouillons et l'envoi.
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.modify";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_PROFILE_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";

type GoogleTokens = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type: "Bearer";
};

function parseGoogleTokens(payload: unknown): GoogleTokens {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Google returned an invalid Gmail token response.");
  }
  const values = payload as Record<string, unknown>;
  if (typeof values.access_token !== "string" || values.token_type !== "Bearer") {
    throw new Error("Google returned an invalid Gmail token response.");
  }
  return {
    access_token: values.access_token,
    token_type: "Bearer",
    ...(typeof values.refresh_token === "string" ? { refresh_token: values.refresh_token } : {}),
    ...(typeof values.expires_in === "number" ? { expires_in: values.expires_in } : {}),
    ...(typeof values.scope === "string" ? { scope: values.scope } : {}),
  };
}

type GoogleProfile = {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
};

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function gmailRedirectUri() {
  return googleOAuthConfiguration({
    redirectEnv: "GOOGLE_GMAIL_REDIRECT_URI",
    redirectPath: "/auth/gmail/callback",
  });
}

function beginGmailOAuth(userId: string): Response {
  assertTokenEncryptionKey();
  const { clientId, redirectUri } = gmailRedirectUri();
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizationUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    // Les contacts servent aux photos ; la boîte marche aussi si on les refuse.
    scope: ["openid", "email", "profile", GMAIL_SCOPE, ...CONTACT_SCOPES].join(" "),
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent select_account",
  }).toString();

  const transaction = Buffer.from(JSON.stringify({ state, verifier, userId })).toString(
    "base64url",
  );
  return responseWithCookies(Response.redirect(authorizationUrl, 302), [
    cookie(GMAIL_OAUTH_COOKIE, transaction, GMAIL_OAUTH_TTL_SECONDS),
  ]);
}

function decodeTransaction(request: Request, returnedState: string | null) {
  const rawTransaction = readCookie(request, GMAIL_OAUTH_COOKIE);
  if (!returnedState || !rawTransaction) {
    throw new Error("The Gmail OAuth response is incomplete.");
  }

  let transaction: { state?: unknown; verifier?: unknown; userId?: unknown };
  try {
    transaction = JSON.parse(Buffer.from(rawTransaction, "base64url").toString("utf8"));
  } catch {
    throw new Error("The Gmail OAuth transaction is invalid.");
  }
  if (
    typeof transaction.state !== "string" ||
    typeof transaction.verifier !== "string" ||
    typeof transaction.userId !== "string" ||
    !safeEqual(returnedState, transaction.state)
  ) {
    throw new Error("The Gmail OAuth state check failed.");
  }
  return { verifier: transaction.verifier, userId: transaction.userId };
}

async function fetchGmailTokens(request: Request, verifier: string): Promise<GoogleTokens> {
  const { clientId, clientSecret, redirectUri } = gmailRedirectUri();
  const tokenResponse = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: new URL(request.url).searchParams.get("code") ?? "",
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenResponse.ok) throw new Error("Google rejected the Gmail authorization code.");
  const tokens = parseGoogleTokens(await tokenResponse.json());
  if (tokens.scope && !tokens.scope.split(/\s+/).includes(GMAIL_SCOPE)) {
    throw new Error("Google did not grant the required Gmail permission.");
  }
  return tokens;
}

async function fetchGoogleProfile(accessToken: string) {
  const response = await fetch(GOOGLE_PROFILE_ENDPOINT, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Google profile lookup failed.");
  const profile = (await response.json()) as GoogleProfile;
  if (
    typeof profile.sub !== "string" ||
    typeof profile.email !== "string" ||
    profile.email_verified !== true
  ) {
    throw new Error("Google did not return a verified Gmail account identity.");
  }
  return { providerUserId: profile.sub, address: profile.email.trim().toLowerCase() };
}

async function completeGmailOAuth(request: Request): Promise<Response> {
  const user = await getCurrentUser(request);
  if (!user) {
    return responseWithCookies(
      Response.redirect(new URL("/login?error=auth_required", appUrl()), 302),
      [expiredCookie(GMAIL_OAUTH_COOKIE)],
    );
  }
  const code = new URL(request.url).searchParams.get("code");
  const transaction = decodeTransaction(request, new URL(request.url).searchParams.get("state"));
  if (!safeEqual(user.id, transaction.userId)) {
    throw new Error("The Gmail OAuth session changed during authorization.");
  }
  if (!code) throw new Error("Google did not return a Gmail authorization code.");

  const tokens = await fetchGmailTokens(request, transaction.verifier);
  const profile = await fetchGoogleProfile(tokens.access_token);
  const grantedScopes =
    typeof tokens.scope === "string"
      ? tokens.scope.split(/\s+/).filter(Boolean)
      : ["openid", "email", "profile", GMAIL_SCOPE];
  const expiresIn = typeof tokens.expires_in === "number" ? tokens.expires_in : 3600;
  await withUser(user.id, async (tx) => {
    const existing = await tx
      .select({
        refreshTokenEncrypted: mailAccounts.refreshTokenEncrypted,
      })
      .from(mailAccounts)
      .where(
        and(
          eq(mailAccounts.userId, user.id),
          eq(mailAccounts.provider, "gmail"),
          eq(mailAccounts.providerUserId, profile.providerUserId),
        ),
      )
      .limit(1);
    const refreshToken =
      typeof tokens.refresh_token === "string"
        ? tokens.refresh_token
        : existing[0]?.refreshTokenEncrypted
          ? decryptToken(existing[0].refreshTokenEncrypted)
          : null;
    if (!refreshToken) {
      throw new Error(
        "Google did not issue a refresh token. Revoke app access and reconnect Gmail.",
      );
    }

    await tx
      .insert(mailAccounts)
      .values({
        userId: user.id,
        provider: "gmail",
        providerUserId: profile.providerUserId,
        address: profile.address,
        accessTokenEncrypted: encryptToken(tokens.access_token),
        refreshTokenEncrypted: encryptToken(refreshToken),
        tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
        scopes: grantedScopes,
        status: "connected",
      })
      .onConflictDoUpdate({
        target: [mailAccounts.userId, mailAccounts.provider, mailAccounts.providerUserId],
        set: {
          address: profile.address,
          accessTokenEncrypted: encryptToken(tokens.access_token),
          refreshTokenEncrypted: encryptToken(refreshToken),
          tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
          scopes: grantedScopes,
          status: "connected",
        },
      });
  });

  return responseWithCookies(
    Response.redirect(new URL("/app/emails?gmail=connected", appUrl()), 302),
    [expiredCookie(GMAIL_OAUTH_COOKIE)],
  );
}

async function getGmailAccounts(request: Request): Promise<Response> {
  const user = await getCurrentUser(request);
  if (!user) return json({ error: "Authentification requise." }, 401);
  const rows = await withUser(user.id, (tx) =>
    tx
      .select({
        id: mailAccounts.id,
        address: mailAccounts.address,
        scopes: mailAccounts.scopes,
        status: mailAccounts.status,
      })
      .from(mailAccounts)
      .where(and(eq(mailAccounts.userId, user.id), eq(mailAccounts.provider, "gmail"))),
  );
  return json({
    accounts: rows.map((account) => ({
      ...account,
      canWrite: account.scopes.includes(GMAIL_SCOPE),
    })),
  });
}

async function revokeGmailAccount(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) return json({ error: "Origine de requête invalide." }, 403);
  const user = await getCurrentUser(request);
  if (!user) return json({ error: "Authentification requise." }, 401);
  const accountId = new URL(request.url).searchParams.get("accountId");
  if (!accountId || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(accountId)) {
    return json({ error: "Identifiant de compte Gmail invalide." }, 400);
  }

  const account = await withUser(user.id, (tx) =>
    tx
      .select({
        id: mailAccounts.id,
        accessTokenEncrypted: mailAccounts.accessTokenEncrypted,
        refreshTokenEncrypted: mailAccounts.refreshTokenEncrypted,
      })
      .from(mailAccounts)
      .where(
        and(
          eq(mailAccounts.id, accountId),
          eq(mailAccounts.userId, user.id),
          eq(mailAccounts.provider, "gmail"),
        ),
      )
      .limit(1),
  );
  const found = account[0];
  if (!found) return json({ error: "Compte Gmail introuvable." }, 404);

  const encryptedToken = found.refreshTokenEncrypted ?? found.accessTokenEncrypted;
  if (encryptedToken) {
    let response: Response;
    try {
      response = await fetch(GOOGLE_REVOKE_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: decryptToken(encryptedToken) }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return json(
        { error: "Google n’a pas pu être contacté pour révoquer l’accès. Réessayez." },
        502,
      );
    }
    if (!response.ok) {
      return json({ error: "Google n’a pas confirmé la révocation. Réessayez." }, 502);
    }
  }

  await withUser(user.id, (tx) =>
    tx
      .delete(mailAccounts)
      .where(and(eq(mailAccounts.id, found.id), eq(mailAccounts.userId, user.id))),
  );
  return json({ ok: true });
}

export async function getAccessToken(
  userId: string,
  account: {
    id: string;
    accessTokenEncrypted: string | null;
    refreshTokenEncrypted: string | null;
    tokenExpiresAt: Date | null;
  },
): Promise<string> {
  if (
    account.accessTokenEncrypted &&
    account.tokenExpiresAt &&
    account.tokenExpiresAt.getTime() > Date.now() + 60_000
  ) {
    return decryptToken(account.accessTokenEncrypted);
  }
  if (!account.refreshTokenEncrypted) {
    throw new Error("The Gmail account has no refresh token.");
  }

  const { clientId, clientSecret } = gmailRedirectUri();
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: decryptToken(account.refreshTokenEncrypted),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    await withUser(userId, (tx) =>
      tx
        .update(mailAccounts)
        .set({ status: "reauth_required" })
        .where(and(eq(mailAccounts.id, account.id), eq(mailAccounts.userId, userId))),
    );
    throw new Error("Google rejected the Gmail refresh token.");
  }
  const tokens = parseGoogleTokens(await response.json());
  const expiresIn = typeof tokens.expires_in === "number" ? tokens.expires_in : 3600;
  const updates = {
    accessTokenEncrypted: encryptToken(tokens.access_token),
    tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
    ...(typeof tokens.refresh_token === "string"
      ? { refreshTokenEncrypted: encryptToken(tokens.refresh_token) }
      : {}),
  };
  await withUser(userId, (tx) =>
    tx
      .update(mailAccounts)
      .set(updates)
      .where(and(eq(mailAccounts.id, account.id), eq(mailAccounts.userId, userId))),
  );
  return tokens.access_token;
}

export async function handleGmailRequest(request: Request): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === "/auth/gmail" && request.method === "GET") {
    const user = await getCurrentUser(request);
    if (!user) {
      return Response.redirect(new URL("/login?error=auth_required", appUrl()), 302);
    }
    try {
      return beginGmailOAuth(user.id);
    } catch (error) {
      console.error(
        "Gmail OAuth start failed",
        error instanceof Error ? error.name : "UnknownError",
      );
      return Response.redirect(new URL("/app/emails?gmail=connect_error", appUrl()), 302);
    }
  }

  if (pathname === "/auth/gmail/callback" && request.method === "GET") {
    if (new URL(request.url).searchParams.has("error")) {
      return responseWithCookies(
        Response.redirect(new URL("/app/emails?gmail=denied", appUrl()), 302),
        [expiredCookie(GMAIL_OAUTH_COOKIE)],
      );
    }
    try {
      return await completeGmailOAuth(request);
    } catch (error) {
      console.error(
        "Gmail OAuth callback failed",
        error instanceof Error ? error.name : "UnknownError",
      );
      return responseWithCookies(
        Response.redirect(new URL("/app/emails?gmail=connect_error", appUrl()), 302),
        [expiredCookie(GMAIL_OAUTH_COOKIE)],
      );
    }
  }

  if (pathname === "/api/mail/accounts" && request.method === "GET") {
    return getGmailAccounts(request);
  }
  if (pathname === "/api/mail/accounts" && request.method === "DELETE") {
    return revokeGmailAccount(request);
  }
  if (pathname.startsWith("/api/mail/")) return handleMailboxRequest(request);
  return null;
}
