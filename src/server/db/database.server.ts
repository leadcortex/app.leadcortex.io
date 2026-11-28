// src/server/db/database.server.ts

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

import * as schema from "./auth-schema";

export type Database = ReturnType<typeof drizzle<typeof schema>>;

type DatabaseVariable = "DATABASE_URL" | "AUTH_DATABASE_URL";

const databases = new Map<DatabaseVariable, Database>();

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
    ssl:
      hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
        ? false
        : "require",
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
