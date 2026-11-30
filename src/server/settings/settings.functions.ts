// src/server/settings/settings.functions.ts
//
// Préférences et paramètres de l'utilisateur, enregistrés en base.
// Les valeurs sont les textes bruts stockés par l'interface (JSON ou chaîne),
// limités en taille et restreints à une liste blanche de clés.

import { createServerFn } from "@tanstack/react-start";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { requireUser } from "../auth/require-user.server";
import { userSettings } from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import { consumeRateLimit } from "../security/rate-limit.server";
import {
  MAX_SETTING_VALUE_BYTES,
  MAX_SETTINGS_PER_SYNC,
  MAX_SETTINGS_PER_USER,
  isSyncedSettingKey,
} from "./settings-keys";

export type SettingsSnapshot = { ownerId: string; values: Record<string, string> };

const keySchema = z.string().max(96).refine(isSyncedSettingKey, "Préférence non autorisée.");
const valueSchema = z
  .string()
  .refine(
    (v) => new TextEncoder().encode(v).byteLength <= MAX_SETTING_VALUE_BYTES,
    "Préférence trop volumineuse.",
  );

export const settingsSyncSchema = z.object({
  set: z
    .array(z.object({ key: keySchema, value: valueSchema }))
    .max(MAX_SETTINGS_PER_SYNC)
    .default([]),
  remove: z.array(keySchema).max(MAX_SETTINGS_PER_SYNC).default([]),
});

export const loadUserSettings = createServerFn({ method: "GET" }).handler(
  async (): Promise<SettingsSnapshot> => {
    const user = await requireUser({ mutation: false });
    consumeRateLimit(`settings-load:${user.id}`, 30);
    const rows = await getDatabase()
      .select({ key: userSettings.key, value: userSettings.value })
      .from(userSettings)
      .where(eq(userSettings.userId, user.id));
    const values: Record<string, string> = {};
    for (const row of rows) {
      if (isSyncedSettingKey(row.key)) {
        values[row.key] = row.value;
      }
    }
    return { ownerId: user.id, values };
  },
);

export const syncUserSettings = createServerFn({ method: "POST" })
  .validator((data: unknown) => settingsSyncSchema.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`settings-sync:${user.id}`, 120);

    const latest = new Map(data.set.map((entry) => [entry.key, entry.value]));
    const db = getDatabase();
    await db.transaction(async (tx) => {
      if (data.remove.length > 0) {
        await tx
          .delete(userSettings)
          .where(and(eq(userSettings.userId, user.id), inArray(userSettings.key, data.remove)));
      }
      if (latest.size === 0) return;

      const [{ total } = { total: 0 }] = await tx
        .select({ total: count() })
        .from(userSettings)
        .where(eq(userSettings.userId, user.id));
      if (total + latest.size > MAX_SETTINGS_PER_USER) {
        const existing = await tx
          .select({ key: userSettings.key })
          .from(userSettings)
          .where(
            and(eq(userSettings.userId, user.id), inArray(userSettings.key, [...latest.keys()])),
          );
        const created = latest.size - existing.length;
        if (total + created > MAX_SETTINGS_PER_USER) {
          throw new Error("Trop de préférences enregistrées.");
        }
      }

      await tx
        .insert(userSettings)
        .values([...latest].map(([key, value]) => ({ userId: user.id, key, value })))
        .onConflictDoUpdate({
          target: [userSettings.userId, userSettings.key],
          set: { value: sql`excluded.value`, updatedAt: sql`now()` },
        });
    });
    return { ok: true as const };
  });
