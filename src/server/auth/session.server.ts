// src/server/auth/session.server.ts

import { count, eq } from "drizzle-orm";

import { authAccounts, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { getBetterAuth } from "./better-auth.server";

export type PublicUser = {
  id: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string;
  avatarUrl: string | null;
  plan: string;
};

export const publicUserColumns = {
  id: users.id,
  email: users.email,
  firstName: users.firstName,
  lastName: users.lastName,
  fullName: users.fullName,
  avatarUrl: users.avatarUrl,
  plan: users.plan,
};

type PublicUserRecord = Pick<
  typeof users.$inferSelect,
  "id" | "email" | "firstName" | "lastName" | "fullName" | "avatarUrl" | "plan"
>;

export function publicUser(user: PublicUserRecord): PublicUser {
  return {
    id: user.id,
    name: user.fullName,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    plan: user.plan,
  };
}

export async function getCurrentUser(request: Request): Promise<PublicUser | null> {
  const session = await getBetterAuth().api.getSession({ headers: request.headers });
  if (!session) return null;

  const rows = await getAuthDatabase()
    .select({ ...publicUserColumns, emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  const row = rows[0];
  if (!row || !row.emailVerified) return null;
  return publicUser(row);
}

/** Moyens de connexion pour l'export RGPD : fournisseur et dates, jamais de jeton ni de mot de passe. */
export async function listSignInMethods(userId: string) {
  return getAuthDatabase()
    .select({
      provider: authAccounts.providerId,
      createdAt: authAccounts.createdAt,
      updatedAt: authAccounts.updatedAt,
    })
    .from(authAccounts)
    .where(eq(authAccounts.userId, userId));
}

/** Nombre de comptes, pour le tableau de bord admin. */
export async function countUsers(): Promise<number> {
  const [row] = await getAuthDatabase().select({ total: count() }).from(users);
  return row?.total ?? 0;
}
