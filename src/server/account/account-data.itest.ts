// src/server/account/account-data.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ currentUserId: "" }));
vi.mock("../auth/session.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../auth/session.server")>()),
  getCurrentUser: async () => ({ id: mocks.currentUserId }),
}));
vi.mock("../http/web.server", () => ({ isSameOriginRequest: () => true }));

import {
  authAccounts,
  authSessions,
  companies,
  companySirens,
  mailAccounts,
  prospectActivities,
  prospects,
  subscriptions,
  userApiKeys,
  userProfiles,
  users,
} from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import { getPreferencesForRequest, updatePreferencesForRequest } from "./preferences.server";
import { deleteUserAccount, exportUserData } from "./privacy.server";

const userA = randomUUID();
const userB = randomUUID();
const request = new Request("https://app.example.test/_serverFn/x", { method: "POST" });

async function seed(owner: string) {
  const prospectId = randomUUID();
  await withUser(owner, async (tx) => {
    await tx.insert(prospects).values({ id: prospectId, userId: owner, email: `${owner}@p.test` });
    await tx.insert(prospectActivities).values({ userId: owner, prospectId, kind: "note" });
    await tx.insert(companies).values({ userId: owner, name: `societe-${owner}` });
    await tx.insert(companySirens).values({ userId: owner, companyKey: owner, siren: "123456789" });
    await tx.insert(subscriptions).values({
      id: `sub_${owner}`,
      userId: owner,
      planId: "pro",
      cycle: "month",
      status: "active",
      customerId: `cus_${owner}`,
      eventAt: new Date(),
    });
    await tx.insert(mailAccounts).values({
      userId: owner,
      provider: "gmail",
      providerUserId: owner,
      address: `${owner}@mail.test`,
      accessTokenEncrypted: "v1.jeton-chiffre",
      refreshTokenEncrypted: "v1.jeton-chiffre",
    });
    await tx.insert(userApiKeys).values({
      userId: owner,
      provider: "OpenAI",
      encryptedKey: "v1.cle-chiffree",
      last4: "1234",
    });
  });
}

beforeAll(async () => {
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@compte.test` },
      { id: userB, email: `b-${userB}@compte.test` },
    ]);
  await getAuthDatabase().insert(authAccounts).values({
    id: randomUUID(),
    userId: userA,
    accountId: "google-a",
    providerId: "google",
    accessToken: "jeton-oauth",
  });
  await getAuthDatabase()
    .insert(authSessions)
    .values({
      id: randomUUID(),
      userId: userA,
      token: randomUUID(),
      expiresAt: new Date(Date.now() + 60_000),
    });
  await seed(userA);
  await seed(userB);
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB]));
});

// Tables non couvertes par db/isolation.itest.ts, testées une à une.
const tables = [
  ["prospect_activities", prospectActivities],
  ["companies", companies],
  ["company_sirens", companySirens],
  ["subscriptions", subscriptions],
] as const;

describe.each(tables)("cloisonnement de %s", (_, table) => {
  test("A ne lit que ses lignes", async () => {
    const rows = await withUser(userA, (tx) => tx.select({ userId: table.userId }).from(table));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.userId === userA)).toBe(true);
  });

  test("A ne modifie ni ne supprime les lignes de B", async () => {
    const updated = await withUser(userA, (tx) =>
      tx
        .update(table)
        .set({ userId: userA })
        .where(eq(table.userId, userB))
        .returning({ userId: table.userId }),
    );
    expect(updated).toEqual([]);
    if (table !== subscriptions) {
      const deleted = await withUser(userA, (tx) =>
        tx.delete(table).where(eq(table.userId, userB)).returning({ userId: table.userId }),
      );
      expect(deleted).toEqual([]);
    }
    const stillThere = await withUser(userB, (tx) =>
      tx.select({ userId: table.userId }).from(table),
    );
    expect(stillThere.length).toBeGreaterThan(0);
  });
});

describe("préférences", () => {
  test("enregistrées, fusionnées, et invisibles pour un autre", async () => {
    mocks.currentUserId = userA;
    await updatePreferencesForRequest(request, {
      targeting: { sectors: ["SaaS"] },
      consents: { productEmails: true },
    });
    const merged = await updatePreferencesForRequest(request, {
      messaging: { language: "fr" },
      consents: { marketingEmails: false },
    });
    expect(merged.targeting).toEqual({ sectors: ["SaaS"] });
    expect(merged.messaging).toEqual({ language: "fr" });
    expect(merged.consents?.productEmails?.granted).toBe(true);
    expect(merged.consents?.marketingEmails?.granted).toBe(false);

    mocks.currentUserId = userB;
    expect(await getPreferencesForRequest(request)).toEqual({});
  });

  test("la base refuse un document trop gros, même sans passer par zod", async () => {
    const huge = { x: "y".repeat(200_000) };
    await expect(
      withUser(userB, (tx) =>
        tx
          .insert(userProfiles)
          .values({ userId: userB, preferences: sql`${JSON.stringify(huge)}::jsonb` }),
      ),
    ).rejects.toThrow();
  });
});

describe("RGPD", () => {
  test("l'export contient les données de A, aucune de B, aucun secret", async () => {
    const data = await exportUserData(userA);
    expect(data.user?.id).toBe(userA);
    expect(data.prospects).toHaveLength(1);
    expect(data.companies).toHaveLength(1);
    const json = JSON.stringify(data);
    expect(json).not.toContain(userB);
    expect(json).not.toContain("chiffre");
    expect(json).not.toContain("jeton-oauth");
  });

  test("A ne peut pas supprimer le compte de B", async () => {
    await expect(
      withUser(userA, (tx) => tx.delete(users).where(eq(users.id, userB)).returning()),
    ).resolves.toEqual([]);
  });

  test("la suppression efface toutes les lignes de A, rien de B", async () => {
    await deleteUserAccount(userA);
    const auth = getAuthDatabase();
    expect(await auth.select().from(users).where(eq(users.id, userA))).toEqual([]);
    expect(await auth.select().from(authAccounts).where(eq(authAccounts.userId, userA))).toEqual(
      [],
    );
    expect(await auth.select().from(authSessions).where(eq(authSessions.userId, userA))).toEqual(
      [],
    );
    const left = await withUser(userA, async (tx) => [
      ...(await tx.select().from(prospects)),
      ...(await tx.select().from(prospectActivities)),
      ...(await tx.select().from(companies)),
      ...(await tx.select().from(companySirens)),
      ...(await tx.select().from(subscriptions)),
      ...(await tx.select().from(mailAccounts)),
      ...(await tx.select().from(userApiKeys)),
      ...(await tx.select().from(userProfiles)),
    ]);
    expect(left).toEqual([]);
    expect((await exportUserData(userB)).prospects).toHaveLength(1);
    await expect(deleteUserAccount(userA)).rejects.toThrow("Compte introuvable.");
  });
});
