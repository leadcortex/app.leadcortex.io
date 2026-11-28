// src/server/db/database.server.ts

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

import * as schema from "./auth-schema";

export type Database = ReturnType<typeof drizzle<typeof schema>>;

type DatabaseVariable = "DATABASE_URL" | "AUTH_DATABASE_URL";

const databases = new Map<DatabaseVariable, Database>();

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const INTERNAL_HOST = /^[a-z][a-z0-9-]{0,62}$/;

export function sslMode(hostname: string): false | "require" {
  if (LOOPBACK_HOSTS.has(hostname)) return false;
  if (process.env.DATABASE_SSL !== "disable") return "require";
  if (!INTERNAL_HOST.test(hostname)) {
    throw new Error("DATABASE_SSL=disable is only allowed for an internal Docker host.");
  }
  return false;
}

function connect(variable: DatabaseVariable): Database {
  const existing = databases.get(variable);
  if (existing) {
    return existing;
  }

  const url = process.env[variable];
  if (!url) {
    throw new Error(`${variable} is required to use the database.`);
  }

  const { hostname } = new URL(url);
  const client = postgres(url, {
    ssl: sslMode(hostname),
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });
  const database = drizzle(client, { schema });
  databases.set(variable, database);
  return database;
}

export function getDatabase(): Database {
  return connect("DATABASE_URL");
}

export function getAuthDatabase(): Database {
  return connect("AUTH_DATABASE_URL");
}
