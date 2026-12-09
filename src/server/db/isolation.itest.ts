// src/server/db/isolation.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  authAccounts,
  authSessions,
  authVerifications,
  companies,
  companySirens,
  mailAccounts,
  prospectActivities,
  prospects,
  userApiKeys,
  userProfiles,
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
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB]));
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
      tx
        .delete(mailAccounts)
        .where(eq(mailAccounts.id, mailOfB))
        .returning({ id: mailAccounts.id }),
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
        await tx
          .insert(prospects)
          .values({ id: draftId, userId: userA, email: "brouillon@prospect.test" });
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
    for (const table of [authAccounts, authSessions, authVerifications]) {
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
    for (const table of [prospects, prospectActivities, companies, companySirens, mailAccounts]) {
      const message = await failureMessage(database.select().from(table).limit(1));
      expect(message).toMatch(/permission denied/);
    }
  });

  test("toute table avec user_id est cloisonnée", async () => {
    const authOnly = ["auth_accounts", "auth_sessions", "auth_two_factors"];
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
    expect(names).toEqual(
      expect.arrayContaining([
        "users",
        "prospects",
        "prospect_activities",
        "lead_lists",
        "lead_list_items",
        "companies",
        "company_sirens",
        "subscriptions",
        "mail_accounts",
        "user_profiles",
        "user_api_keys",
        "tasks",
        "deals",
        "sequences",
        "sequence_steps",
        "sequence_enrollments",
        "sequence_sends",
        "sequence_opt_outs",
        ...authOnly,
      ]),
    );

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

  test("liste exacte des droits par rôle sur toutes les tables", async () => {
    const crud = ["DELETE", "INSERT", "SELECT", "UPDATE"];
    const expected: Record<string, Record<string, string[]>> = {
      auth_accounts: { lc_auth: crud },
      auth_sessions: { lc_auth: crud },
      admin_audit_log: { lc_app: ["INSERT", "SELECT"] },
      auth_two_factors: { lc_auth: crud },
      auth_verifications: { lc_auth: crud },
      companies: { lc_app: crud },
      deals: { lc_app: crud },
      company_sirens: { lc_app: crud },
      lead_list_items: { lc_app: crud },
      lead_lists: { lc_app: crud },
      complimentary_access: {
        lc_app: ["SELECT(created_at)", "SELECT(reason)", "SELECT(until)", "SELECT(user_id)"],
        lc_auth: crud,
      },
      mail_accounts: { lc_app: crud },
      prospect_activities: { lc_app: crud },
      prospects: { lc_app: crud },
      sequence_enrollments: { lc_app: crud },
      sequence_opt_outs: { lc_app: ["INSERT", "SELECT"] },
      sequence_sends: { lc_app: ["INSERT", "SELECT", "UPDATE"] },
      sequence_steps: { lc_app: crud },
      sequences: { lc_app: crud },
      subscriptions: { lc_app: ["INSERT", "SELECT", "UPDATE"] },
      tasks: { lc_app: crud },
      user_api_keys: { lc_app: crud },
      user_profiles: { lc_app: ["INSERT", "SELECT", "UPDATE"] },
      users: {
        lc_app: [
          "DELETE",
          "SELECT",
          "UPDATE(avatar_url)",
          "UPDATE(first_name)",
          "UPDATE(full_name)",
          "UPDATE(last_login_at)",
          "UPDATE(last_name)",
          "UPDATE(locale)",
          "UPDATE(updated_at)",
        ],
        lc_auth: crud,
      },
    };

    const rows = await getDatabase().execute<{
      table_name: string;
      grantee: string;
      privilege: string;
    }>(sql`
      with relations as (
        select c.oid, c.relname, c.relowner, c.relacl
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
      ),
      table_grants as (
        select r.relname as table_name, a.grantee, a.privilege_type as privilege
        from relations r
        cross join lateral aclexplode(coalesce(r.relacl, acldefault('r', r.relowner))) a
      ),
      column_grants as (
        select r.relname as table_name, a.grantee,
               a.privilege_type || '(' || att.attname || ')' as privilege
        from relations r
        join pg_attribute att on att.attrelid = r.oid and att.attnum > 0 and not att.attisdropped
        cross join lateral aclexplode(att.attacl) a
        where att.attacl is not null
      )
      select g.table_name, case when g.grantee = 0 then 'PUBLIC' else ro.rolname end as grantee,
             g.privilege
      from (select * from table_grants union all select * from column_grants) g
      left join pg_roles ro on ro.oid = g.grantee
      where g.grantee = 0 or ro.rolname in ('lc_app', 'lc_auth')
    `);

    const tables = await getDatabase().execute<{ table_name: string }>(sql`
      select c.relname as table_name
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
    `);
    expect([...tables].map((row) => row.table_name).sort()).toEqual(Object.keys(expected).sort());

    const actual: Record<string, Record<string, string[]>> = {};
    for (const row of rows) {
      const table = (actual[row.table_name] ??= {});
      (table[row.grantee] ??= []).push(row.privilege);
    }
    for (const table of Object.values(actual)) {
      for (const grantee of Object.keys(table)) table[grantee]!.sort();
    }
    expect(actual).toEqual(expected);
  });
});

describe("profil et clés API cloisonnés", () => {
  const sealedOfB = "v1.chiffre-de-b";

  beforeAll(async () => {
    for (const owner of [userA, userB]) {
      await withUser(owner, async (tx) => {
        await tx.insert(userProfiles).values({ userId: owner, role: `role-${owner}` });
        await tx.insert(userApiKeys).values({
          userId: owner,
          provider: "OpenAI",
          encryptedKey: `v1.chiffre-${owner}`,
          last4: "1234",
        });
      });
    }
    await withUser(userB, (tx) =>
      tx.update(userApiKeys).set({ encryptedKey: sealedOfB }).where(eq(userApiKeys.userId, userB)),
    );
  });

  test("A ne lit que son profil et ses clés", async () => {
    const profiles = await withUser(userA, (tx) =>
      tx.select({ userId: userProfiles.userId }).from(userProfiles),
    );
    expect(profiles).toEqual([{ userId: userA }]);
    const keys = await withUser(userA, (tx) =>
      tx.select({ userId: userApiKeys.userId }).from(userApiKeys),
    );
    expect(keys).toEqual([{ userId: userA }]);
  });

  test("A ne modifie ni ne supprime ceux de B", async () => {
    const updatedProfile = await withUser(userA, (tx) =>
      tx
        .update(userProfiles)
        .set({ role: "piraté" })
        .where(eq(userProfiles.userId, userB))
        .returning({ userId: userProfiles.userId }),
    );
    expect(updatedProfile).toHaveLength(0);
    const updatedKey = await withUser(userA, (tx) =>
      tx
        .update(userApiKeys)
        .set({ encryptedKey: "v1.remplace" })
        .where(eq(userApiKeys.userId, userB))
        .returning({ userId: userApiKeys.userId }),
    );
    expect(updatedKey).toHaveLength(0);
    const deletedKey = await withUser(userA, (tx) =>
      tx
        .delete(userApiKeys)
        .where(eq(userApiKeys.userId, userB))
        .returning({ userId: userApiKeys.userId }),
    );
    expect(deletedKey).toHaveLength(0);

    const [profileOfB] = await withUser(userB, (tx) => tx.select().from(userProfiles));
    expect(profileOfB?.role).toBe(`role-${userB}`);
    const [keyOfB] = await withUser(userB, (tx) => tx.select().from(userApiKeys));
    expect(keyOfB?.encryptedKey).toBe(sealedOfB);
  });

  test("A ne crée rien au nom de B et ne supprime pas de profil", async () => {
    for (const work of [
      () =>
        withUser(userA, (tx) =>
          tx
            .insert(userApiKeys)
            .values({ userId: userB, provider: "Groq", encryptedKey: "v1.x", last4: "abcd" }),
        ),
      () =>
        withUser(userA, (tx) =>
          tx.update(userProfiles).set({ userId: userB }).where(eq(userProfiles.userId, userA)),
        ),
    ]) {
      expect(await failureMessage(work())).toMatch(/row-level security|duplicate key/);
    }
    const message = await failureMessage(
      withUser(userA, (tx) => tx.delete(userProfiles).where(eq(userProfiles.userId, userA))),
    );
    expect(message).toMatch(/permission denied/);
  });

  test("lc_auth ne lit ni profils ni clés", async () => {
    for (const table of [userProfiles, userApiKeys]) {
      const message = await failureMessage(getAuthDatabase().select().from(table).limit(1));
      expect(message).toMatch(/permission denied/);
    }
  });
});
