// src/server/auth/google-config.server.ts

import { appUrl } from "../http/web.server";

export function googleOAuthConfiguration(options?: {
  redirectEnv?: string;
  redirectPath?: string;
}) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are not configured.");
  }

  const redirectPath = options?.redirectPath ?? "/auth/google/callback";
  const redirectUri = new URL(
    process.env[options?.redirectEnv ?? "GOOGLE_REDIRECT_URI"] ?? redirectPath,
    appUrl(),
  );
  if (
    redirectUri.origin !== appUrl().origin ||
    redirectUri.pathname !== redirectPath ||
    redirectUri.search ||
    redirectUri.hash
  ) {
    throw new Error(
      `${options?.redirectEnv ?? "GOOGLE_REDIRECT_URI"} must be the same-origin callback URL.`,
    );
  }

  return { clientId, clientSecret, redirectUri: redirectUri.toString() };
}
