// src/server/db/app-access.itest.ts

import "dotenv/config";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { handleBetterAuthRequest } from "../auth/better-auth.server";
import { handleProfileRequest } from "../auth/profile.server";
import { getCurrentUser } from "../auth/session.server";
import { handleGmailRequest } from "../mail/gmail.server";
import { authVerifications, mailAccounts, users } from "./auth-schema";
import { getAuthDatabase } from "./database.server";
import { withUser } from "./with-user.server";

vi.setConfig({ testTimeout: 40_000, hookTimeout: 60_000 });

const mailpit = "http://127.0.0.1:8025/api/v1";
const run = randomUUID().slice(0, 8);
const email = `acces-${run}@test.localhost`;
const password = "Correct-Cheval-Pile-42";
const otherUserId = randomUUID();
const mailAccountId = randomUUID();
const otherMailAccountId = randomUUID();
const realFetch = globalThis.fetch;
const mailIds: string[] = [];
let userId = "";
let sessionCookie = "";

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  if (url.startsWith("https://api.pwnedpasswords.com/range/")) {
    return Promise.resolve(new Response("0018A45C4D1DEF81644B54AB7F969B88D65:3", { status: 200 }));
  }
  return realFetch(input, init);
}

function authCall(path: string, body?: unknown, cookie?: string): Promise<Response> {
  const headers = new Headers({ origin: appOrigin() });
  if (cookie) headers.set("cookie", cookie);
  if (body !== undefined) headers.set("content-type", "application/json");
  return handleBetterAuthRequest(
    new Request(new URL(path, appOrigin()), {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    "203.0.113.20",
  );
}

async function verificationLink(address: string): Promise<URL> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const response = await realFetch(
      `${mailpit}/search?query=${encodeURIComponent(`to:"${address}"`)}`,
    );
    const { messages } = (await response.json()) as { messages: Array<{ ID: string }> };
    for (const message of messages) if (!mailIds.includes(message.ID)) mailIds.push(message.ID);
    if (messages[0]) {
      const detail = (await (await realFetch(`${mailpit}/message/${messages[0].ID}`)).json()) as {
        Text: string;
      };
      const match = detail.Text.match(/https?:\/\/\S+/);
      if (match) return new URL(match[0]);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("No verification e-mail.");
}

async function signIn(): Promise<string> {
  const response = await authCall("/api/auth/sign-in/email", { email, password });
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("better-auth.session_token="));
  if (!cookie) throw new Error("No session cookie.");
  return cookie.split(";")[0]!;
}

function requestWith(cookie: string, path: string, init: RequestInit & { origin?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set("cookie", cookie);
  if (init.origin) headers.set("origin", init.origin);
  return new Request(new URL(path, appOrigin()), { ...init, headers });
}

const authenticatedRequest = (path: string, init: RequestInit & { origin?: string } = {}) =>
  requestWith(sessionCookie, path, init);

function legacyDevelopmentToken(): string {
  const payload = `${Date.now()}.${randomBytes(32).toString("base64url")}`;
  const signature = createHmac("sha256", randomBytes(32))
    .update(`dev.${payload}`)
    .digest("base64url");
  return `dev.${payload}.${signature}`;
}

beforeAll(async () => {
  vi.stubGlobal("fetch", fakeFetch);
  // Inscription pendant la bêta : le compte doit être marqué membre fondateur.
  vi.stubEnv("BETA_MODE", "true");
  expect(
    (await authCall("/api/auth/sign-up/email", { name: "Essai", email, password })).status,
  ).toBe(200);
  vi.unstubAllEnvs();
  const link = await verificationLink(email);
  const verified = await handleBetterAuthRequest(
    new Request(new URL(link.pathname + link.search, appOrigin())),
    "203.0.113.20",
  );
  expect(verified.status).toBe(302);
  sessionCookie = await signIn();

  const database = getAuthDatabase();
  const [created] = await database
    .update(users)
    .set({ firstName: "Avant" })
    .where(eq(users.email, email))
    .returning({ id: users.id });
  userId = created!.id;
  await database.insert(users).values({ id: otherUserId, email: `autre-${run}@app-access.test` });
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
  vi.unstubAllGlobals();
  const database = getAuthDatabase();
  const ids = [userId, otherUserId].filter(Boolean);
  await database.delete(authVerifications).where(inArray(authVerifications.value, ids));
  await database.delete(users).where(inArray(users.id, ids));
  if (mailIds.length > 0) {
    await realFetch(`${mailpit}/messages`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ IDs: mailIds }),
    });
  }
});

describe("une seule porte : Better Auth", () => {
  test("une session Better Auth retrouve son utilisateur", async () => {
    const user = await getCurrentUser(authenticatedRequest("/app"));
    expect(user).toMatchObject({ id: userId, firstName: "Avant", email });
  });

  test("adresse non confirmée : aucun utilisateur", async () => {
    const database = getAuthDatabase();
    await database.update(users).set({ emailVerified: false }).where(eq(users.id, userId));
    try {
      expect(await getCurrentUser(authenticatedRequest("/app"))).toBeNull();
    } finally {
      await database.update(users).set({ emailVerified: true }).where(eq(users.id, userId));
    }
  });

  test("un cookie lc_session de l'ancien format, y compris dev., ne donne aucun accès", async () => {
    for (const token of [randomBytes(32).toString("base64url"), legacyDevelopmentToken()]) {
      const cookie = `lc_session=${encodeURIComponent(token)}`;
      expect(await getCurrentUser(requestWith(cookie, "/app"))).toBeNull();
      const response = await handleProfileRequest(requestWith(cookie, "/api/me"));
      expect(response.status).toBe(401);
    }
  });

  test("GET /api/me : 401 sans session, 200 avec", async () => {
    const anonymous = await handleProfileRequest(new Request(new URL("/api/me", appOrigin())));
    expect(anonymous.status).toBe(401);
    const response = await handleProfileRequest(authenticatedRequest("/api/me"));
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { user: { id: string } };
    expect(payload.user.id).toBe(userId);
  });

  test("PATCH /api/me change le prénom en base", async () => {
    const response = await handleProfileRequest(
      authenticatedRequest("/api/me", {
        method: "PATCH",
        origin: appOrigin(),
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: "Après" }),
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { user: { firstName: string } };
    expect(payload.user.firstName).toBe("Après");

    const [stored] = await getAuthDatabase()
      .select({ firstName: users.firstName, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, userId));
    expect(stored).toEqual({ firstName: "Après", fullName: "Après" });
  });

  test("PATCH /api/me depuis une origine étrangère : 403", async () => {
    const response = await handleProfileRequest(
      authenticatedRequest("/api/me", {
        method: "PATCH",
        origin: "https://attaquant.example",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: "Pirate" }),
      }),
    );
    expect(response.status).toBe(403);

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

  test("membre fondateur : posé à l'inscription en bêta, ni lc_app ni le navigateur ne le changent", async () => {
    const founderOf = async (id: string) =>
      (
        await getAuthDatabase()
          .select({ since: users.founderSince })
          .from(users)
          .where(eq(users.id, id))
      )[0]?.since;
    const since = await founderOf(userId);
    expect(since).toBeInstanceOf(Date);
    // Compte créé hors bêta : pas fondateur.
    expect(await founderOf(otherUserId)).toBeNull();
    // lc_app lit sa propre ligne mais n'a pas le droit d'écrire la colonne.
    const [own] = await withUser(userId, (tx) =>
      tx.select({ since: users.founderSince }).from(users).where(eq(users.id, userId)),
    );
    expect(own?.since?.getTime()).toBe(since!.getTime());
    await expect(
      withUser(userId, (tx) =>
        tx.update(users).set({ founderSince: null }).where(eq(users.id, userId)),
      ),
    ).rejects.toThrow();
    // Better Auth (input: false) refuse ou ignore le champ envoyé par le navigateur.
    await authCall("/api/auth/update-user", { founderSince: null }, sessionCookie);
    await authCall("/api/auth/sign-up/email", {
      name: "Autre",
      email: `fondateur-${run}@test.localhost`,
      password,
      founderSince: new Date().toISOString(),
    });
    expect((await founderOf(userId))?.getTime()).toBe(since!.getTime());
    const [forged] = await getAuthDatabase()
      .select({ id: users.id, since: users.founderSince })
      .from(users)
      .where(eq(users.email, `fondateur-${run}@test.localhost`));
    if (forged) {
      expect(forged.since).toBeNull();
      await getAuthDatabase().delete(users).where(eq(users.id, forged.id));
    }
  });

  test("après sign-out, le même cookie reçoit 401", async () => {
    const cookie = await signIn();
    expect((await handleProfileRequest(requestWith(cookie, "/api/me"))).status).toBe(200);
    expect((await authCall("/api/auth/sign-out", {}, cookie)).status).toBe(200);
    expect((await handleProfileRequest(requestWith(cookie, "/api/me"))).status).toBe(401);
    expect(await getCurrentUser(requestWith(cookie, "/app"))).toBeNull();
  });
});
