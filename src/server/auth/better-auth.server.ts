// src/server/auth/better-auth.server.ts

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { haveIBeenPwned } from "better-auth/plugins";
import { Redis } from "ioredis";

import { authAccounts, authSessions, authVerifications, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { sendMail } from "../mail/mailer.server";
import { CLIENT_IP_HEADER } from "../security/client-ip.server";
import { createRedisRateLimitStorage } from "../security/rate-limit.server";
import { existingAccountEmail, resetPasswordEmail, verificationEmail } from "./auth-emails";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required to use Better Auth.`);
  return value;
}

function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return "unknown";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" || typeof code === "number"
    ? `${error.name} ${code}`
    : error.name;
}

function deliver(to: string, email: { subject: string; text: string }): void {
  sendMail({ to, ...email }).catch((error: unknown) => {
    console.error("[auth] e-mail non envoyé :", errorSummary(error));
  });
}

function createRedis(url: string): Redis {
  const redis = new Redis(url, {
    connectTimeout: 2_000,
    commandTimeout: 1_000,
    maxRetriesPerRequest: 1,
  });
  redis.on("error", () => undefined);
  return redis;
}

function googleProvider() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { google: { clientId, clientSecret } } : {};
}

function createAuth() {
  const baseURL = requiredEnv("APP_URL");
  const secret = requiredEnv("BETTER_AUTH_SECRET");
  const origin = new URL(baseURL).origin;
  const redis = createRedis(requiredEnv("REDIS_URL"));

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
    database: drizzleAdapter(getAuthDatabase(), {
      provider: "pg",
      schema: {
        user: users,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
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
    },
    socialProviders: googleProvider(),
    user: {
      fields: {
        name: "fullName",
        image: "avatarUrl",
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customStorage: createRedisRateLimitStorage(redis),
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 3600, max: 5 },
        "/request-password-reset": { window: 3600, max: 3 },
        "/send-verification-email": { window: 3600, max: 3 },
        "/reset-password": { window: 600, max: 5 },
        "/get-session": false,
      },
    },
    plugins: [haveIBeenPwned()],
    logger: {
      level: "warn",
      log: (level, message, ...args) => {
        const details = args.map(errorSummary).filter((value) => value !== "unknown");
        const line = ["[better-auth]", message, ...details].join(" ");
        if (level === "error") console.error(line);
        else console.warn(line);
      },
    },
    advanced: {
      disableOriginCheck: false,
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
