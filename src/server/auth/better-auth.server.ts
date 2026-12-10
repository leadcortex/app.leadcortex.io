// src/server/auth/better-auth.server.ts

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { haveIBeenPwned, twoFactor } from "better-auth/plugins";

import {
  authAccounts,
  authSessions,
  authTwoFactors,
  authVerifications,
  users,
} from "../db/auth-schema";
import { isBetaActive } from "../billing/beta.server";
import { getAuthDatabase } from "../db/database.server";
import { sendMail } from "../mail/mailer.server";
import { CLIENT_IP_HEADER, withClientIp } from "../security/client-ip.server";
import { getRateLimitStorage } from "../security/rate-limit.server";
import { assertHttpsAvatar } from "./avatar-url.server";
import { isLocalApp } from "./local-app.server";
import { existingAccountEmail, resetPasswordEmail, verificationEmail } from "./auth-emails";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required to use Better Auth.`);
  return value;
}

function singleLine(value: string): string {
  return Array.from(value, (char) => {
    const code = char.codePointAt(0) ?? 0;
    const control = code < 0x20 || (code >= 0x7f && code <= 0x9f);
    return control || code === 0x2028 || code === 0x2029 ? " " : char;
  }).join("");
}

function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const code = (error as { code?: unknown }).code;
  return singleLine(
    typeof code === "string" || typeof code === "number" ? `${error.name} ${code}` : error.name,
  );
}

function deliver(to: string, email: { subject: string; text: string }): void {
  sendMail({ to, ...email }).catch((error: unknown) => {
    console.error("[auth] e-mail non envoyé :", errorSummary(error));
  });
}

function googleProvider() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { google: { clientId, clientSecret } } : {};
}

function createAuth() {
  const baseURL = requiredEnv("APP_URL");
  // SESSION_SECRET : nom utilisé par l'ancienne version, accepté pour ne pas
  // obliger à recréer la variable sur l'hébergeur.
  const secret = process.env.BETTER_AUTH_SECRET || requiredEnv("SESSION_SECRET");
  const origin = new URL(baseURL).origin;

  const verificationLink = (token: string) => {
    const url = new URL("/api/auth/verify-email", origin);
    url.searchParams.set("token", token);
    url.searchParams.set("callbackURL", "/login?verified=1");
    return url.href;
  };
  const resetLink = (token: string) => {
    const url = new URL("/reset-password", origin);
    url.searchParams.set("token", token);
    return url.href;
  };

  return betterAuth({
    baseURL,
    secret,
    trustedOrigins: [origin],
    onAPIError: {
      throw: true,
      errorURL: new URL("/login", origin).href,
    },
    database: drizzleAdapter(getAuthDatabase(), {
      provider: "pg",
      schema: {
        user: users,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        twoFactor: authTwoFactors,
      },
    }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      requireEmailVerification: true,
      minPasswordLength: 12,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 1800,
      sendResetPassword: async ({ user, token }) => {
        deliver(user.email, resetPasswordEmail(resetLink(token)));
      },
      onExistingUserSignUp: async ({ user }) => {
        deliver(user.email, existingAccountEmail(new URL("/login", origin).href));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      expiresIn: 3600,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, token }) => {
        deliver(user.email, verificationEmail(verificationLink(token)));
      },
    },
    verification: {
      storeIdentifier: "hashed",
    },
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        disableImplicitLinking: true,
      },
    },
    disabledPaths: [
      "/list-sessions",
      "/revoke-session",
      "/revoke-sessions",
      "/revoke-other-sessions",
      "/get-access-token",
      "/refresh-token",
      "/account-info",
      "/verify-password",
      // Codes par e-mail non utilisés : seul le TOTP (application) et les codes de secours servent.
      "/two-factor/send-otp",
      "/two-factor/verify-otp",
    ],
    socialProviders: googleProvider(),
    user: {
      fields: {
        name: "fullName",
        image: "avatarUrl",
      },
      additionalFields: {
        // input: false : jamais modifiable par le navigateur (inscription ni mise à jour).
        founderSince: { type: "date", required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            assertHttpsAvatar(user);
            // Bêta gratuite : le compte est marqué membre fondateur, dans la même insertion.
            if (isBetaActive()) return { data: { ...user, founderSince: new Date() } };
          },
        },
        update: {
          before: async (user) => {
            assertHttpsAvatar(user);
          },
        },
      },
    },
    rateLimit: {
      // Sur l'ordinateur (localhost), pas de limite : évite « Trop de tentatives ».
      enabled: !isLocalApp(),
      window: 60,
      max: 100,
      customStorage: getRateLimitStorage(),
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 3600, max: 5 },
        "/request-password-reset": { window: 3600, max: 3 },
        "/send-verification-email": { window: 3600, max: 3 },
        "/reset-password": { window: 600, max: 5 },
        "/change-password": { window: 60, max: 5 },
        "/verify-password": { window: 60, max: 5 },
        "/two-factor/enable": { window: 60, max: 5 },
        "/two-factor/disable": { window: 60, max: 5 },
        "/two-factor/get-totp-uri": { window: 60, max: 5 },
        "/two-factor/generate-backup-codes": { window: 60, max: 5 },
        "/two-factor/verify-totp": { window: 60, max: 5 },
        "/two-factor/verify-backup-code": { window: 60, max: 5 },
        "/get-session": false,
        "/sign-out": false,
      },
    },
    plugins: [
      haveIBeenPwned(),
      // Mot de passe exigé pour activer, désactiver ou lire le secret : une session volée ne suffit pas.
      twoFactor({ issuer: "Sonavit", backupCodeOptions: { storeBackupCodes: "encrypted" } }),
    ],
    hooks: {
      // Changer de mot de passe ferme toujours les autres sessions, quoi que demande le client.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/change-password") return;
        return { context: { body: { ...ctx.body, revokeOtherSessions: true } } };
      }),
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    logger: {
      level: "warn",
      log: (level, message, ...args) => {
        const details = args.map(errorSummary).filter((value) => value !== "unknown");
        const line = singleLine(["[better-auth]", message, ...details].join(" "));
        if (level === "error") console.error(line);
        else console.warn(line);
      },
    },
    advanced: {
      disableOriginCheck: false,
      // En production : cookies Secure avec préfixe __Secure- (httpOnly et SameSite=Lax par défaut).
      useSecureCookies: process.env.NODE_ENV === "production" ? true : undefined,
      backgroundTasks: {
        handler: (promise) => {
          void promise;
        },
      },
      ipAddress: {
        ipAddressHeaders: [CLIENT_IP_HEADER],
      },
      database: {
        generateId: "uuid",
      },
    },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function getBetterAuth() {
  if (auth) return auth;
  auth = createAuth();
  return auth;
}

export const AUTH_MIN_RESPONSE_MS = 400;

const SIGN_IN_PATH = "/api/auth/sign-in/email";
const flooredPaths = new Set([
  SIGN_IN_PATH,
  "/api/auth/sign-up/email",
  "/api/auth/request-password-reset",
]);
const WRONG_CREDENTIALS_BODY = JSON.stringify({
  message: "Invalid email or password",
  code: "INVALID_EMAIL_OR_PASSWORD",
});

async function asWrongCredentials(response: Response): Promise<Response> {
  if (response.status !== 403) return response;
  let code: unknown;
  try {
    code = ((await response.clone().json()) as { code?: unknown } | null)?.code;
  } catch {
    return response;
  }
  if (code !== "EMAIL_NOT_VERIFIED") return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(WRONG_CREDENTIALS_BODY, { status: 401, statusText: "UNAUTHORIZED", headers });
}

async function withoutSessionTokens(response: Response): Promise<Response> {
  if (!response.headers.get("content-type")?.includes("application/json")) return response;
  const text = await response.clone().text();
  if (!text) return response;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return response;
  }
  if (!body || typeof body !== "object") return response;
  const record = body as { token?: unknown; session?: unknown };
  const session = record.session as { token?: unknown } | null | undefined;
  if (!("token" in record) && !(session && typeof session === "object" && "token" in session)) {
    return response;
  }
  delete record.token;
  if (session && typeof session === "object") delete session.token;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(body), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleBetterAuthRequest(
  request: Request,
  clientIp: string | undefined,
): Promise<Response> {
  const startedAt = performance.now();
  const pathname = new URL(request.url).pathname;
  const floored = flooredPaths.has(pathname);
  try {
    const response = await getBetterAuth().handler(withClientIp(request, clientIp));
    return await withoutSessionTokens(
      pathname === SIGN_IN_PATH ? await asWrongCredentials(response) : response,
    );
  } finally {
    if (floored) {
      const remaining = AUTH_MIN_RESPONSE_MS - (performance.now() - startedAt);
      if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    }
  }
}
