// src/server/db/with-user.server.ts

import { sql } from "drizzle-orm";

import { getDatabase, type Database } from "./database.server";

export type UserTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function withUser<T>(
  userId: string,
  work: (tx: UserTransaction) => Promise<T>,
): Promise<T> {
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
    throw new Error("Identifiant utilisateur invalide.");
  }

  return getDatabase().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return work(tx);
  });
}
