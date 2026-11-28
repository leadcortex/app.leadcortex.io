// src/server/db/app-access.itest.ts

import "dotenv/config";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { handleAuthRequest, getCurrentUser } from "../auth/auth.server";
import { handleGmailRequest } from "../mail/gmail.server";
import { mailAccounts, sessions, users } from "./auth-schema";
import { getAuthDatabase } from "./database.server";
import { withUser } from "./with-user.server";

const userId = randomUUID();
const otherUserId = randomUUID();
const token = randomBytes(32).toString("base64url");
const mailAccountId = randomUUID();
const otherMailAccountId = randomUUID();

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

function tokenHash(value: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required for this test.");
  return createHmac("sha256", secret).update(value).digest("hex");
}

function authenticatedRequest(path: string, init: RequestInit & { origin?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set("cookie", `lc_session=${encodeURIComponent(token)}`);
  if (init.origin) headers.set("origin", init.origin);
  return new Request(new URL(path, appOrigin()), { ...init, headers });
}

beforeAll(async () => {
  const database = getAuthDatabase();
  await database.insert(users).values([
    { id: userId, email: `acces-${userId}@app-access.test`, firstName: "Avant" },
    { id: otherUserId, email: `autre-${otherUserId}@app-access.test` },
  ]);
  await database.insert(sessions).values({
    userId,
    tokenHash: tokenHash(token),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  for (const [owner, id] of [
    [userId, mailAccountId],
    [otherUserId, otherMailAccountId],
  ] as const) {
    await withUser(owner, (tx) =>
      tx.insert(mailAccounts).values({
        id,
        userId: owner,
        provider: "gmail",
        providerUserId: owner,
        address: `${owner}@mail.test`,
      }),
    );
  }
});

afterAll(async () => {
  const database = getAuthDatabase();
  await database.delete(users).where(eq(users.id, userId));
  await database.delete(users).where(eq(users.id, otherUserId));
});

describe("code branché sur les rôles limités", () => {
  test("une session héritée retrouve son utilisateur", async () => {
    const user = await getCurrentUser(authenticatedRequest("/app"));
    expect(user).toMatchObject({ id: userId, firstName: "Avant" });
  });

  test("PATCH /api/me change le prénom en base", async () => {
    const response = await handleAuthRequest(
      authenticatedRequest("/api/me", {
        method: "PATCH",
        origin: appOrigin(),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: "Après" }),
      }),
    );
    expect(response?.status).toBe(200);
    const payload = (await response!.json()) as { user: { firstName: string } };
    expect(payload.user.firstName).toBe("Après");

    const [stored] = await getAuthDatabase()
      .select({ firstName: users.firstName, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, userId));
    expect(stored).toEqual({ firstName: "Après", fullName: "Après" });
  });

  test("PATCH /api/me depuis une origine étrangère : 403", async () => {
    const response = await handleAuthRequest(
      authenticatedRequest("/api/me", {
        method: "PATCH",
        origin: "https://attaquant.example",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: "Pirate" }),
      }),
    );
    expect(response?.status).toBe(403);

    const [stored] = await getAuthDatabase()
      .select({ firstName: users.firstName })
      .from(users)
      .where(eq(users.id, userId));
    expect(stored?.firstName).not.toBe("Pirate");
  });

  test("les comptes Gmail listés sont ceux de l'utilisateur", async () => {
    const response = await handleGmailRequest(authenticatedRequest("/api/mail/accounts"));
    expect(response?.status).toBe(200);
    const payload = (await response!.json()) as { accounts: Array<{ id: string }> };
    expect(payload.accounts.map((account) => account.id)).toEqual([mailAccountId]);
  });
});
