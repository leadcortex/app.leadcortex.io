// src/server/db/database.server.ts

import { createHmac } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

import * as schema from "./auth-schema";

export type Database = ReturnType<typeof drizzle<typeof schema>>;

type DatabaseVariable = "DATABASE_URL" | "AUTH_DATABASE_URL";

const databases = new Map<string, Database>();

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const INTERNAL_HOST = "postgres";

export function sslMode(hostname: string): false | "require" {
  if (LOOPBACK_HOSTS.has(hostname)) return false;
  if (process.env.DATABASE_SSL !== "disable") return "require";
  if (hostname !== INTERNAL_HOST) {
    throw new Error('DATABASE_SSL=disable is only allowed for the internal "postgres" host.');
  }
  return false;
}

function connect(variable: DatabaseVariable): Database {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`${variable} is required to use the database.`);
  }
  return connectUrl(variable, url);
}

function connectUrl(cacheKey: string, url: string): Database {
  const existing = databases.get(cacheKey);
  if (existing) {
    return existing;
  }

  const { hostname } = new URL(url);
  const client = postgres(url, {
    ssl: sslMode(hostname),
    max: 5,
    idle_timeout: 20,
    // Neon en offre gratuite met plusieurs secondes à se réveiller.
    connect_timeout: 30,
    prepare: false,
  });
  const database = drizzle(client, { schema });
  databases.set(cacheKey, database);
  return database;
}

/**
 * Mode « adresse unique » : seule DATABASE_URL est définie, avec l'adresse du
 * propriétaire de la base (hébergement simple, ex. Neon). Les rôles lc_app et
 * lc_auth sont créés par scripts/prepare-db.mjs pendant `npm run db:migrate`,
 * avec un mot de passe dérivé du secret de l'application : on s'y connecte en
 * remplaçant l'identifiant dans l'adresse, et les règles RLS s'appliquent.
 */
export function isSingleUrlMode(): boolean {
  return !process.env.AUTH_DATABASE_URL;
}

/** Même calcul que scripts/prepare-db.mjs. */
export function derivedRolePassword(role: string, secret: string): string {
  return createHmac("sha256", secret).update(`leadcortex-db-role:${role}`).digest("hex");
}

function roleUrl(role: "lc_app" | "lc_auth"): string {
  const ownerUrl = process.env.DATABASE_URL;
  const secret = process.env.BETTER_AUTH_SECRET || process.env.SESSION_SECRET;
  if (!ownerUrl || !secret) {
    throw new Error("DATABASE_URL and BETTER_AUTH_SECRET (or SESSION_SECRET) are required.");
  }
  const url = new URL(ownerUrl);
  url.username = role;
  url.password = derivedRolePassword(role, secret);
  return url.toString();
}

export function getDatabase(): Database {
  return isSingleUrlMode() ? connectUrl("lc_app", roleUrl("lc_app")) : connect("DATABASE_URL");
}

export function getAuthDatabase(): Database {
  return isSingleUrlMode()
    ? connectUrl("lc_auth", roleUrl("lc_auth"))
    : connect("AUTH_DATABASE_URL");
}
