// src/server/auth/local-app.server.ts

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalHost(hostname: string): boolean {
  return LOCAL_HOSTS.has(hostname);
}

/** Vrai seulement si le site tourne sur l'ordinateur (APP_URL en localhost), jamais en production. */
export function isLocalApp(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === "production") return false;
  const value = env.APP_URL;
  if (!value) return false;
  try {
    return isLocalHost(new URL(value).hostname);
  } catch {
    return false;
  }
}
