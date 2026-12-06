// src/server/billing/complimentary.server.ts
//
// Accès offert par l'admin, sans Stripe. Lecture de sa propre ligne : lc_app (withUser).
// Écriture et liste de tous les comptes : rôle lc_auth (comme countUsers), appelées
// seulement depuis admin.server.ts, derrière runAdminAction.

import { asc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";

import { complimentaryAccess, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";

/** « Sans fin » : date lointaine plutôt que null, pour une seule règle until > now(). */
export const FOREVER = new Date("9999-12-31T00:00:00Z");

// Fin calculée par la base (horloge unique), à partir d'une liste fermée.
const UNTIL = {
  "1m": sql`now() + interval '1 month'`,
  "3m": sql`now() + interval '3 months'`,
  "1y": sql`now() + interval '1 year'`,
  forever: sql`'9999-12-31T00:00:00Z'::timestamptz`,
};

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

const GrantInput = z.strictObject({
  email,
  duration: z.enum(["1m", "3m", "1y", "forever"]),
  reason: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((value) => value || null),
});
const RevokeInput = z.strictObject({ email });

export type GrantInput = z.infer<typeof GrantInput>;

export function parseGrant(data: unknown): GrantInput {
  const result = GrantInput.safeParse(data);
  if (!result.success) throw new Error("Données invalides.");
  return result.data;
}

export function parseRevoke(data: unknown): z.infer<typeof RevokeInput> {
  const result = RevokeInput.safeParse(data);
  if (!result.success) throw new Error("Données invalides.");
  return result.data;
}

/** Fin de l'accès offert en cours de l'utilisateur, ou null. */
export async function complimentaryUntil(userId: string): Promise<Date | null> {
  const [row] = await withUser(userId, (tx) =>
    tx
      .select({ until: complimentaryAccess.until })
      .from(complimentaryAccess)
      .where(eq(complimentaryAccess.userId, userId)),
  );
  return row && row.until.getTime() > Date.now() ? row.until : null;
}

async function userIdByEmail(value: string): Promise<string | null> {
  const [row] = await getAuthDatabase()
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.email})`, value));
  return row?.id ?? null;
}

/** Offre ou prolonge (remplace la date). Faux si aucun compte ne porte cet e-mail. */
export async function grantComplimentary(input: GrantInput, grantedBy: string): Promise<boolean> {
  const userId = await userIdByEmail(input.email);
  if (!userId) return false;
  const values = { until: UNTIL[input.duration], reason: input.reason, grantedBy };
  await getAuthDatabase()
    .insert(complimentaryAccess)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: complimentaryAccess.userId, set: values });
  return true;
}

export async function revokeComplimentary(value: string): Promise<void> {
  const userId = await userIdByEmail(value);
  if (userId) {
    await getAuthDatabase()
      .delete(complimentaryAccess)
      .where(eq(complimentaryAccess.userId, userId));
  }
}

export async function listComplimentary() {
  return getAuthDatabase()
    .select({
      email: users.email,
      until: complimentaryAccess.until,
      reason: complimentaryAccess.reason,
    })
    .from(complimentaryAccess)
    .innerJoin(users, eq(users.id, complimentaryAccess.userId))
    .where(gt(complimentaryAccess.until, sql`now()`))
    .orderBy(asc(complimentaryAccess.until));
}
