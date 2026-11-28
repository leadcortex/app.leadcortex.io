// src/server/auth/google-config.server.ts

import { appUrl } from "../http/web.server";

export function googleOAuthConfiguration(options: { redirectEnv: string; redirectPath: string }) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are not configured.");
  }

  const { redirectEnv, redirectPath } = options;
  const redirectUri = new URL(process.env[redirectEnv] ?? redirectPath, appUrl());
  if (
    redirectUri.origin !== appUrl().origin ||
    redirectUri.pathname !== redirectPath ||
    redirectUri.search ||
    redirectUri.hash
  ) {
    throw new Error(`${redirectEnv} must be the same-origin callback URL.`);
  }

  return { clientId, clientSecret, redirectUri: redirectUri.toString() };
}
