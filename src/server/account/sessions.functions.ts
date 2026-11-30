// src/server/account/sessions.functions.ts
//
// Sessions actives de l'utilisateur (paramètres > Sécurité) : liste des
// appareils connectés et révocation. Les jetons de session ne sortent jamais
// du serveur : le navigateur ne reçoit qu'un identifiant de ligne.

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import { z } from "zod";

import { currentSessionTokenHash } from "../auth/auth.server";
import { requireUser } from "../auth/require-user.server";
import { sessions } from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import { consumeRateLimit } from "../security/rate-limit.server";

export type SessionDto = {
  id: string;
  userAgent: string | null;
  createdAt: number;
  expiresAt: number;
  current: boolean;
};

export const listMySessions = createServerFn({ method: "GET" }).handler(
  async (): Promise<SessionDto[]> => {
    const user = await requireUser({ mutation: false });
    consumeRateLimit(`sessions-list:${user.id}`, 30);
    const currentHash = currentSessionTokenHash(getRequest());
    const rows = await getDatabase()
      .select({
        id: sessions.id,
        tokenHash: sessions.tokenHash,
        userAgent: sessions.userAgent,
        createdAt: sessions.createdAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(and(eq(sessions.userId, user.id), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.createdAt))
      .limit(50);
    return rows.map((row) => ({
      id: row.id,
      userAgent: row.userAgent ? row.userAgent.slice(0, 300) : null,
      createdAt: row.createdAt.getTime(),
      expiresAt: row.expiresAt.getTime(),
      current: currentHash !== null && row.tokenHash === currentHash,
    }));
  },
);

export const revokeMySession = createServerFn({ method: "POST" })
  .validator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser({ mutation: true });
    consumeRateLimit(`sessions-write:${user.id}`, 30);
    const currentHash = currentSessionTokenHash(getRequest());
    // La session actuelle se ferme avec « Se déconnecter », pas ici.
    await getDatabase()
      .delete(sessions)
      .where(
        and(
          eq(sessions.id, data.id),
          eq(sessions.userId, user.id),
          ...(currentHash ? [ne(sessions.tokenHash, currentHash)] : []),
        ),
      );
    return { ok: true as const };
  });

export const revokeOtherSessions = createServerFn({ method: "POST" }).handler(async () => {
  const user = await requireUser({ mutation: true });
  consumeRateLimit(`sessions-write:${user.id}`, 30);
  const currentHash = currentSessionTokenHash(getRequest());
  if (!currentHash) return { ok: false as const };
  await getDatabase()
    .delete(sessions)
    .where(and(eq(sessions.userId, user.id), ne(sessions.tokenHash, currentHash)));
  return { ok: true as const };
});
