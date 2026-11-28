// src/server/db/isolation.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  authAccounts,
  authIdentities,
  authSessions,
  authVerifications,
  mailAccounts,
  prospects,
  sessions,
  users,
} from "./auth-schema";
import { getAuthDatabase, getDatabase } from "./database.server";
import { withUser } from "./with-user.server";

async function failureMessage(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    const parts: string[] = [];
    let current: unknown = error;
    while (current instanceof Error) {
      parts.push(current.message);
      current = current.cause;
    }
    return parts.join(" | ");
  }
  throw new Error("La requête aurait dû échouer.");
}

const userA = randomUUID();
const userB = randomUUID();
const prospectsOfA = [randomUUID(), randomUUID()];
const prospectsOfB = [randomUUID(), randomUUID()];
const mailOfA = randomUUID();
const mailOfB = randomUUID();

beforeAll(async () => {
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@isolation.test` },
      { id: userB, email: `b-${userB}@isolation.test` },
    ]);
  for (const [owner, ids, mailId] of [
    [userA, prospectsOfA, mailOfA],
    [userB, prospectsOfB, mailOfB],
  ] as const) {
    await withUser(owner, async (tx) => {
      await tx
        .insert(prospects)
        .values(ids.map((id) => ({ id, userId: owner, email: `${id}@prospect.test` })));
      await tx.insert(mailAccounts).values({
        id: mailId,
        userId: owner,
        provider: "google",
        providerUserId: owner,
        address: `${owner}@mail.test`,
      });
    });
  }
});

afterAll(async () => {
  await getAuthDatabase().delete(users).where(inArray(users.id, [userA, userB]));
});

describe("cloisonnement par utilisateur", () => {
  test("A ne voit que ses prospects", async () => {
    const seenByB = await withUser(userB, (tx) => tx.select({ id: prospects.id }).from(prospects));
    expect(seenByB.map((row) => row.id).sort()).toEqual([...prospectsOfB].sort());

    const seenByA = await withUser(userA, (tx) =>
      tx.select({ id: prospects.id, userId: prospects.userId }).from(prospects),
    );
    expect(seenByA.map((row) => row.id).sort()).toEqual([...prospectsOfA].sort());
    expect(seenByA.every((row) => row.userId === userA)).toBe(true);

    const mailSeenByA = await withUser(userA, (tx) =>
      tx.select({ id: mailAccounts.id }).from(mailAccounts),
    );
    expect(mailSeenByA.map((row) => row.id)).toEqual([mailOfA]);
  });

  test("A ne peut ni modifier ni supprimer ceux de B", async () => {
    const targetId = prospectsOfB[0];
    const updated = await withUser(userA, (tx) =>
      tx
        .update(prospects)
        .set({ companyName: "piratée" })
        .where(eq(prospects.id, targetId))
        .returning({ id: prospects.id }),
    );
    expect(updated).toHaveLength(0);

    const deleted = await withUser(userA, (tx) =>
      tx.delete(prospects).where(eq(prospects.id, targetId)).returning({ id: prospects.id }),
    );
    expect(deleted).toHaveLength(0);

    const mailDeleted = await withUser(userA, (tx) =>
      tx.delete(mailAccounts).where(eq(mailAccounts.id, mailOfB)).returning({ id: mailAccounts.id }),
    );
    expect(mailDeleted).toHaveLength(0);

    const [stillThere] = await withUser(userB, (tx) =>
      tx.select().from(prospects).where(eq(prospects.id, targetId)),
    );
    expect(stillThere).toBeDefined();
    expect(stillThere.companyName).toBeNull();

    const mailStillThere = await withUser(userB, (tx) =>
      tx.select({ id: mailAccounts.id }).from(mailAccounts).where(eq(mailAccounts.id, mailOfB)),
    );
    expect(mailStillThere).toHaveLength(1);
  });

  test("A ne peut pas créer au nom de B", async () => {
    const message = await failureMessage(
      withUser(userA, (tx) =>
        tx.insert(prospects).values({ userId: userB, email: "intrus@prospect.test" }),
      ),
    );
    expect(message).toMatch(/row-level security/);

    const mailMessage = await failureMessage(
      withUser(userA, (tx) =>
        tx.insert(mailAccounts).values({
          userId: userB,
          provider: "google",
          providerUserId: "intrus",
          address: "intrus@mail.test",
        }),
      ),
    );
    expect(mailMessage).toMatch(/row-level security/);

    const moveMessage = await failureMessage(
      withUser(userA, (tx) =>
        tx.update(prospects).set({ userId: userB }).where(eq(prospects.id, prospectsOfA[0])),
      ),
    );
    expect(moveMessage).toMatch(/row-level security/);
  });

  test("A ne peut pas lire le compte de B", async () => {
    const seen = await withUser(userA, (tx) => tx.select({ id: users.id }).from(users));
    expect(seen.map((row) => row.id)).toEqual([userA]);

    const both = await getAuthDatabase()
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, [userA, userB]));
    expect(both).toHaveLength(2);
  });

  test("sans utilisateur, rien n'est visible", async () => {
    await withUser(userA, (tx) => tx.select({ id: prospects.id }).from(prospects));
    const database = getDatabase();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const [seenProspects, seenMail, seenUsers] = await Promise.all([
        database.select({ id: prospects.id }).from(prospects),
        database.select({ id: mailAccounts.id }).from(mailAccounts),
        database.select({ id: users.id }).from(users),
      ]);
      expect(seenProspects).toHaveLength(0);
      expect(seenMail).toHaveLength(0);
      expect(seenUsers).toHaveLength(0);
    }
  });

  test("identifiant invalide refusé", async () => {
    await expect(withUser("", async () => 1)).rejects.toThrow(/invalide/);
    await expect(withUser("1 or 1=1", async () => 1)).rejects.toThrow(/invalide/);
  });

  test("erreur dans le travail : tout est annulé", async () => {
    const draftId = randomUUID();
    await expect(
      withUser(userA, async (tx) => {
        await tx.insert(prospects).values({ id: draftId, userId: userA, email: "brouillon@prospect.test" });
        throw new Error("échec volontaire");
      }),
    ).rejects.toThrow("échec volontaire");

    const found = await withUser(userA, (tx) =>
      tx.select({ id: prospects.id }).from(prospects).where(eq(prospects.id, draftId)),
    );
    expect(found).toHaveLength(0);
  });
});

describe("droits des rôles", () => {
  test("lc_app ne lit pas les secrets d'authentification", async () => {
    const database = getDatabase();
    for (const table of [authAccounts, authSessions, authVerifications, sessions, authIdentities]) {
      const message = await failureMessage(database.select().from(table).limit(1));
      expect(message).toMatch(/permission denied/);
    }
  });

  test("lc_app ne change ni plan, ni email, ni email_verified", async () => {
    for (const change of [
      { plan: "enterprise" },
      { email: `vole-${userA}@isolation.test` },
      { emailVerified: true },
    ]) {
      const message = await failureMessage(
        withUser(userA, (tx) => tx.update(users).set(change).where(eq(users.id, userA))),
      );
      expect(message).toMatch(/permission denied/);
    }

    const renamed = await withUser(userA, (tx) =>
      tx
        .update(users)
        .set({ firstName: "Alice" })
        .where(eq(users.id, userA))
        .returning({ firstName: users.firstName }),
    );
    expect(renamed).toEqual([{ firstName: "Alice" }]);

    const [account] = await getAuthDatabase()
      .select({ plan: users.plan, emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.id, userA));
    expect(account).toEqual({ plan: "free", emailVerified: false });
  });

  test("lc_auth ne lit pas les données métier", async () => {
    const database = getAuthDatabase();
    for (const table of [prospects, mailAccounts]) {
      const message = await failureMessage(database.select().from(table).limit(1));
      expect(message).toMatch(/permission denied/);
    }
  });

  test("toute table avec user_id est cloisonnée", async () => {
    const authOnly = ["auth_accounts", "auth_sessions", "sessions", "auth_identities"];
    const rows = await getDatabase().execute<{
      table_name: string;
      rls: boolean;
      forced: boolean;
      app_privileges: boolean;
    }>(sql`
      select c.relname as table_name,
             c.relrowsecurity as rls,
             c.relforcerowsecurity as forced,
             (has_table_privilege('lc_app', c.oid, 'select')
               or has_table_privilege('lc_app', c.oid, 'insert')
               or has_table_privilege('lc_app', c.oid, 'update')
               or has_table_privilege('lc_app', c.oid, 'delete')
               or has_table_privilege('lc_app', c.oid, 'truncate')
               or has_table_privilege('lc_app', c.oid, 'references')
               or has_table_privilege('lc_app', c.oid, 'trigger')
               or has_any_column_privilege('lc_app', c.oid, 'select, insert, update, references')
             ) as app_privileges
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind in ('r', 'p')
        and (c.relname = 'users'
          or exists (
            select 1 from pg_attribute a
            where a.attrelid = c.oid and a.attname = 'user_id' and not a.attisdropped
          ))
    `);
    const tables = [...rows];
    const names = tables.map((row) => row.table_name);
    expect(names).toEqual(expect.arrayContaining(["users", "prospects", "mail_accounts", ...authOnly]));

    for (const row of tables) {
      if (authOnly.includes(row.table_name)) {
        expect({ table: row.table_name, app: row.app_privileges }).toEqual({
          table: row.table_name,
          app: false,
        });
      } else {
        expect({ table: row.table_name, rls: row.rls, forced: row.forced }).toEqual({
          table: row.table_name,
          rls: true,
          forced: true,
        });
      }
    }
  });
});
