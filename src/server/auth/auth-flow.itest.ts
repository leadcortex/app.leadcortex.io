// src/server/auth/auth-flow.itest.ts

import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { handleOAuthUserInfo } from "better-auth/oauth2";

import { authAccounts, authSessions, authVerifications, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { CLIENT_IP_HEADER } from "../security/client-ip.server";
import { RATE_LIMIT_PREFIX } from "../security/rate-limit.server";
import { AUTH_MIN_RESPONSE_MS, getBetterAuth, handleBetterAuthRequest } from "./better-auth.server";

vi.setConfig({ testTimeout: 40_000 });

// Comportement en ligne : limites de tentatives actives même si APP_URL est en localhost.
vi.mock("./local-app.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./local-app.server")>()),
  isLocalApp: () => false,
}));

const mailpit = "http://127.0.0.1:8025/api/v1";
const run = randomUUID().slice(0, 8);
const domain = "test.localhost";
const clientIp = "203.0.113.10";
const goodPassword = "Correct-Cheval-Pile-42";
const leakedPassword = "motdepasse-divulgue";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const realFetch = globalThis.fetch;
const mailIds: string[] = [];
let redis: Redis;
let counter = 0;

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

function newAddress(label: string): string {
  counter += 1;
  return `${label}-${counter}-${run}@${domain}`;
}

function sha1(value: string): string {
  return createHash("sha1").update(value).digest("hex").toUpperCase();
}

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  if (url.startsWith("https://api.pwnedpasswords.com/range/")) {
    const prefix = url.slice(-5).toUpperCase();
    const leaked = sha1(leakedPassword);
    const lines = ["0018A45C4D1DEF81644B54AB7F969B88D65:3"];
    if (leaked.startsWith(prefix)) lines.push(`${leaked.slice(5)}:42`);
    return Promise.resolve(new Response(lines.join("\r\n"), { status: 200 }));
  }
  return realFetch(input, init);
}

type CallOptions = {
  method?: "GET" | "POST";
  body?: unknown;
  cookie?: string;
  origin?: string | null;
  headers?: Record<string, string>;
};

function call(path: string, options: CallOptions = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  const origin = options.origin === undefined ? appOrigin() : options.origin;
  if (origin) headers.set("origin", origin);
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const request = new Request(new URL(path, appOrigin()), {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return handleBetterAuthRequest(request, clientIp);
}

const signUp = (email: string, password = goodPassword, extra: Record<string, unknown> = {}) =>
  call("/api/auth/sign-up/email", { body: { name: "Essai", email, password, ...extra } });

const signIn = (email: string, password = goodPassword) =>
  call("/api/auth/sign-in/email", { body: { email, password } });

function sessionCookie(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("better-auth.session_token="));
  if (!cookie) throw new Error("No session cookie.");
  return cookie.split(";")[0]!;
}

type MailSummary = { ID: string; Subject: string };

async function mailsTo(address: string): Promise<MailSummary[]> {
  const response = await realFetch(
    `${mailpit}/search?query=${encodeURIComponent(`to:"${address}"`)}`,
  );
  const { messages } = (await response.json()) as { messages: MailSummary[] };
  for (const message of messages) if (!mailIds.includes(message.ID)) mailIds.push(message.ID);
  return messages;
}

async function waitForMail(address: string, subject: string, count = 1): Promise<string> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const found = (await mailsTo(address)).filter((message) => message.Subject === subject);
    if (found.length >= count) {
      const detail = (await (await realFetch(`${mailpit}/message/${found[0]!.ID}`)).json()) as {
        Text: string;
      };
      return detail.Text.replaceAll("\r\n", "\n");
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No e-mail "${subject}".`);
}

function linkIn(text: string): URL {
  const match = text.match(/https?:\/\/\S+/);
  if (!match) throw new Error("No link in e-mail.");
  return new URL(match[0]);
}

const verifySubject = "Confirmez votre adresse e-mail LeadCortex";
const resetSubject = "Réinitialisez votre mot de passe LeadCortex";
const existingSubject = "Vous avez déjà un compte LeadCortex";

async function verifiedAccount(label: string): Promise<string> {
  const email = newAddress(label);
  expect((await signUp(email)).status).toBe(200);
  const link = linkIn(await waitForMail(email, verifySubject));
  const response = await call(link.pathname + link.search, { origin: null });
  expect(response.status).toBe(302);
  return email;
}

async function clearCounters(): Promise<void> {
  let cursor = "0";
  do {
    const [next, keys] = await redis.scan(cursor, "MATCH", `${RATE_LIMIT_PREFIX}*`, "COUNT", 500);
    if (keys.length > 0) await redis.del(...keys);
    cursor = next;
  } while (cursor !== "0");
}

beforeAll(() => {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required for this test.");
  redis = new Redis(url, { maxRetriesPerRequest: 1 });
  vi.stubGlobal("fetch", fakeFetch);
});

beforeEach(async () => {
  await clearCounters();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await clearCounters();
  redis.disconnect();
  const database = getAuthDatabase();
  const created = await database
    .select({ id: users.id })
    .from(users)
    .where(like(users.email, `%-${run}@${domain}`));
  const ids = created.map((row) => row.id);
  if (ids.length > 0) {
    await database.delete(authVerifications).where(inArray(authVerifications.value, ids));
    await database.delete(users).where(inArray(users.id, ids));
  }
  if (mailIds.length > 0) {
    await realFetch(`${mailpit}/messages`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ IDs: mailIds }),
    });
  }
});

async function snapshot(response: Response) {
  const headers = [...response.headers].filter(([name]) => name !== "date");
  const { status, statusText } = response;
  return { status, statusText, headers, body: await response.text() };
}

test("inscription puis connexion refusée tant que l'adresse n'est pas confirmée", async () => {
  const email = newAddress("attente");
  const created = await signUp(email);
  expect(created.status).toBe(200);
  expect(created.headers.getSetCookie()).toEqual([]);
  await waitForMail(email, verifySubject);

  const response = await signIn(email);
  expect(response.status).toBe(401);
  expect(response.headers.getSetCookie()).toEqual([]);
  await waitForMail(email, verifySubject, 2);
});

test("énumération en deux temps : adresse neuve et adresse prise répondent pareil à la connexion", async () => {
  const taken = await verifiedAccount("victime");
  const fresh = newAddress("neuve");
  const chosen = "Choisi-Par-Attaquant-99";

  const takenSignUp = await signUp(taken, chosen);
  const freshSignUp = await signUp(fresh, chosen);
  expect(takenSignUp.status).toBe(freshSignUp.status);
  expect(takenSignUp.headers.getSetCookie()).toEqual(freshSignUp.headers.getSetCookie());

  const takenSignIn = await snapshot(await signIn(taken, chosen));
  const freshSignIn = await snapshot(await signIn(fresh, chosen));
  expect(takenSignIn.status).toBe(401);
  expect(freshSignIn).toEqual(takenSignIn);
  expect(JSON.parse(freshSignIn.body)).toEqual({
    code: "INVALID_EMAIL_OR_PASSWORD",
    message: "Invalid email or password",
  });

  const takenResend = await snapshot(
    await call("/api/auth/send-verification-email", { body: { email: taken } }),
  );
  const freshResend = await snapshot(
    await call("/api/auth/send-verification-email", { body: { email: fresh } }),
  );
  expect(freshResend).toEqual(takenResend);

  const takenReset = await snapshot(
    await call("/api/auth/request-password-reset", { body: { email: taken } }),
  );
  const freshReset = await snapshot(
    await call("/api/auth/request-password-reset", { body: { email: fresh } }),
  );
  expect(freshReset).toEqual(takenReset);

  await waitForMail(fresh, verifySubject, 3);
});

test("erreurs Better Auth renvoyées vers /login, jamais vers la page anglaise", async () => {
  const replayed = await call("/api/auth/callback/google", { origin: null });
  expect(replayed.status).toBe(302);
  expect(replayed.headers.get("location")).toBe(`${appOrigin()}/login?error=state_not_found`);

  const page = await call("/api/auth/error?error=state_mismatch", { origin: null });
  expect(page.status).toBe(302);
  expect(page.headers.get("location")).toBe(`${appOrigin()}/login?error=state_mismatch`);
});

test("le lien de confirmation ouvre la voie, la connexion réussit ensuite", async () => {
  const email = newAddress("confirme");
  await signUp(email);
  const link = linkIn(await waitForMail(email, verifySubject));
  expect(link.origin).toBe(appOrigin());
  expect(link.pathname).toBe("/api/auth/verify-email");
  expect(link.searchParams.get("callbackURL")).toBe("/login?verified=1");

  const verified = await call(link.pathname + link.search, { origin: null });
  expect(verified.status).toBe(302);
  expect(verified.headers.get("location")).toBe("/login?verified=1");
  expect(verified.headers.getSetCookie()).toEqual([]);

  const response = await signIn(email);
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("better-auth.session_token="));
  expect(cookie).toMatch(/;\s*HttpOnly/i);
  expect(cookie).toMatch(/;\s*SameSite=Lax/i);
});

test("second clic sur le lien : aucune session créée", async () => {
  const email = newAddress("double");
  await signUp(email);
  const link = linkIn(await waitForMail(email, verifySubject));
  await call(link.pathname + link.search, { origin: null });

  const again = await call(link.pathname + link.search, { origin: null });
  expect(again.status).toBe(302);
  expect(again.headers.getSetCookie()).toEqual([]);

  const [user] = await getAuthDatabase()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email));
  const sessions = await getAuthDatabase()
    .select({ id: authSessions.id })
    .from(authSessions)
    .where(inArray(authSessions.userId, [user!.id]));
  expect(sessions).toEqual([]);
});

test("inscription avec une adresse déjà prise : même statut et même forme de réponse, e-mail 'compte existant'", async () => {
  const email = await verifiedAccount("prise");
  const fresh = await signUp(newAddress("libre"));
  const duplicate = await signUp(email, "Autre-Mot-De-Passe-77");

  expect(duplicate.status).toBe(fresh.status);
  expect(duplicate.headers.getSetCookie()).toEqual(fresh.headers.getSetCookie());
  const freshBody = (await fresh.json()) as { user: Record<string, unknown> };
  const duplicateBody = (await duplicate.json()) as { user: Record<string, unknown> };
  expect(Object.keys(duplicateBody).sort()).toEqual(Object.keys(freshBody).sort());
  expect(Object.keys(duplicateBody.user).sort()).toEqual(Object.keys(freshBody.user).sort());
  expect(duplicateBody).not.toHaveProperty("token");
  expect(duplicateBody.user.emailVerified).toBe(false);
  expect(duplicateBody.user.id).toMatch(uuidPattern);
  expect(freshBody.user.id).toMatch(uuidPattern);

  const text = await waitForMail(email, existingSubject);
  expect(linkIn(text).href).toBe(`${appOrigin()}/login`);
});

test("mauvais mot de passe et adresse inconnue : réponses identiques", async () => {
  const email = await verifiedAccount("mdp");
  const pending = newAddress("pas-confirme");
  await signUp(pending);

  const wrong = await signIn(email, "Mauvais-Mot-De-Passe-1");
  const unknown = await signIn(newAddress("inconnu"), "Mauvais-Mot-De-Passe-1");
  const wrongPending = await signIn(pending, "Mauvais-Mot-De-Passe-1");

  const expected = { status: wrong.status, body: await wrong.json() };
  expect(expected.status).toBe(401);
  expect({ status: unknown.status, body: await unknown.json() }).toEqual(expected);
  expect({ status: wrongPending.status, body: await wrongPending.json() }).toEqual(expected);
});

test("mot de passe de 11 caractères refusé ; mot de passe divulgué refusé", async () => {
  const short = await signUp(newAddress("court"), "A".repeat(11));
  expect(short.status).toBe(400);
  expect(((await short.json()) as { code: string }).code).toBe("PASSWORD_TOO_SHORT");

  const leakedEmail = newAddress("divulgue");
  const leaked = await signUp(leakedEmail, leakedPassword);
  expect(leaked.status).toBe(400);
  expect(((await leaked.json()) as { code: string }).code).toBe("PASSWORD_COMPROMISED");

  const rows = await getAuthDatabase()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, leakedEmail));
  expect(rows).toEqual([]);
});

test("mot de passe oublié : même réponse pour adresse inconnue", async () => {
  const email = await verifiedAccount("oubli");
  const known = await call("/api/auth/request-password-reset", { body: { email } });
  const unknown = await call("/api/auth/request-password-reset", {
    body: { email: newAddress("oubli-inconnu") },
  });

  expect(known.status).toBe(200);
  expect({ status: unknown.status, body: await unknown.json() }).toEqual({
    status: known.status,
    body: await known.json(),
  });
});

test("le lien de réinitialisation sert une seule fois et ferme les sessions", async () => {
  const email = await verifiedAccount("reset");
  const cookie = sessionCookie(await signIn(email));

  await call("/api/auth/request-password-reset", { body: { email } });
  const link = linkIn(await waitForMail(email, resetSubject));
  expect(`${link.origin}${link.pathname}`).toBe(`${appOrigin()}/reset-password`);
  const token = link.searchParams.get("token");
  expect(token).toBeTruthy();

  const newPassword = "Nouveau-Mot-De-Passe-2026";
  const first = await call("/api/auth/reset-password", { body: { token, newPassword } });
  expect(first.status).toBe(200);

  const second = await call("/api/auth/reset-password", {
    body: { token, newPassword: "Encore-Un-Autre-2026" },
  });
  expect(second.status).toBe(400);

  const session = await call("/api/auth/get-session", { cookie });
  expect(await session.json()).toBeNull();

  expect((await signIn(email)).status).toBe(401);
  expect((await signIn(email, newPassword)).status).toBe(200);
});

test("le jeton de réinitialisation n'est pas lisible dans auth_verifications", async () => {
  const email = await verifiedAccount("hache");
  await call("/api/auth/request-password-reset", { body: { email } });
  const token = linkIn(await waitForMail(email, resetSubject)).searchParams.get("token")!;

  const rows = await getAuthDatabase()
    .select({ identifier: authVerifications.identifier, value: authVerifications.value })
    .from(authVerifications);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.identifier).not.toContain(token);
    expect(row.value).not.toContain(token);
  }
});

test("6e connexion ratée en une minute : 429, même avec x-forwarded-for différent", async () => {
  const email = newAddress("essais");
  const statuses: number[] = [];
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await call("/api/auth/sign-in/email", {
      body: { email, password: "Mauvais-Mot-De-Passe-1" },
      headers: {
        [CLIENT_IP_HEADER]: `192.0.2.${attempt}`,
        "x-forwarded-for": `198.51.100.${attempt}`,
      },
    });
    statuses.push(response.status);
  }
  expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
});

test("origine étrangère refusée ; callbackURL externe refusé", async () => {
  const email = await verifiedAccount("origine");

  const foreign = await call("/api/auth/sign-in/email", {
    body: { email, password: goodPassword },
    origin: "https://attaquant.example",
  });
  expect(foreign.status).toBe(403);
  expect(foreign.headers.getSetCookie()).toEqual([]);

  const external = await signUp(newAddress("rappel"), goodPassword, {
    callbackURL: "https://attaquant.example/piege",
  });
  expect(external.status).toBe(403);

  const resetExternal = await call("/api/auth/request-password-reset", {
    body: { email, redirectTo: "https://attaquant.example/piege" },
  });
  expect(resetExternal.status).toBe(403);

  const relative = newAddress("relatif");
  expect(
    (await signUp(relative, goodPassword, { callbackURL: "/piege?message=appelez-nous" })).status,
  ).toBe(200);
  const text = await waitForMail(relative, verifySubject);
  expect(text).not.toContain("piege");
  expect(linkIn(text).searchParams.get("callbackURL")).toBe("/login?verified=1");
});

test("update-user ne peut pas changer plan, email ni emailVerified", async () => {
  const email = await verifiedAccount("profil");
  const cookie = sessionCookie(await signIn(email));

  for (const body of [{ plan: "pro" }, { email: newAddress("vol") }, { emailVerified: false }]) {
    const response = await call("/api/auth/update-user", { body, cookie });
    expect(response.status).toBe(400);
  }

  const [row] = await getAuthDatabase()
    .select({ plan: users.plan, email: users.email, emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.email, email));
  expect(row).toEqual({ plan: "free", email, emailVerified: true });
});

test("Redis injoignable : sign-in refusé, get-session et sign-out fonctionnent", async () => {
  const email = await verifiedAccount("redis");
  const cookie = sessionCookie(await signIn(email));
  const saved = process.env.REDIS_URL;
  vi.resetModules();
  process.env.REDIS_URL = "redis://127.0.0.1:1";
  try {
    const isolated = await import("./better-auth.server");
    const request = (path: string, body?: unknown, sessionCookieValue?: string) =>
      isolated.handleBetterAuthRequest(
        new Request(new URL(path, appOrigin()), {
          method: body === undefined ? "GET" : "POST",
          headers: {
            origin: appOrigin(),
            "content-type": "application/json",
            ...(sessionCookieValue ? { cookie: sessionCookieValue } : {}),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        clientIp,
      );

    const refused = await request("/api/auth/sign-in/email", { email, password: goodPassword });
    expect(refused.status).toBe(429);
    expect(refused.headers.getSetCookie()).toEqual([]);

    const session = await request("/api/auth/get-session");
    expect(session.status).toBe(200);

    const signOut = await request("/api/auth/sign-out", {}, cookie);
    expect(signOut.status).toBe(200);
  } finally {
    process.env.REDIS_URL = saved;
  }
});

test("SMTP injoignable : inscription répond comme d'habitude, aucun lien dans le journal", async () => {
  const output: string[] = [];
  const capture = (...args: unknown[]) => {
    output.push(args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(" "));
  };
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(capture),
  );
  const saved = process.env.SMTP_PORT;
  process.env.SMTP_PORT = "1";
  try {
    const response = await signUp(newAddress("smtp"));
    expect(response.status).toBe(200);
    expect((await response.json()) as Record<string, unknown>).not.toHaveProperty("token");

    const deadline = Date.now() + 15_000;
    const failureLogged = () => output.some((line) => line.includes("e-mail non envoyé"));
    while (!failureLogged() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(failureLogged()).toBe(true);
    const journal = output.join("\n");
    expect(journal).not.toMatch(/https?:\/\//);
    expect(journal).not.toContain("token");
    expect(journal).not.toContain(goodPassword);
  } finally {
    process.env.SMTP_PORT = saved;
    for (const spy of spies) spy.mockRestore();
  }
});

test("' Ana@Test.localhost ' et 'ana@test.localhost' sont le même compte", async () => {
  const lower = `ana-${run}@${domain}`;
  const mixed = `Ana-${run}@Test.localhost`;

  expect((await signUp(` ${mixed} `)).status).toBe(400);
  expect((await signUp(mixed)).status).toBe(200);
  expect((await signUp(lower, "Autre-Mot-De-Passe-77")).status).toBe(200);
  await waitForMail(lower, existingSubject);

  const rows = await getAuthDatabase()
    .select({ email: users.email })
    .from(users)
    .where(like(users.email, `%na-${run}@${domain}`));
  expect(rows).toEqual([{ email: lower }]);
});

test("aucun jeton brut vers le navigateur ; routes de jetons fermées", async () => {
  const email = await verifiedAccount("jetons");
  const signedIn = await signIn(email);
  expect(signedIn.status).toBe(200);
  const signedInBody = (await signedIn.json()) as Record<string, unknown>;
  expect(signedInBody).not.toHaveProperty("token");
  expect(signedInBody.user).toBeTruthy();
  const cookie = sessionCookie(signedIn);

  const session = await call("/api/auth/get-session", { cookie });
  const sessionBody = (await session.json()) as { session: Record<string, unknown> };
  expect(sessionBody.session.id).toBeTruthy();
  expect(sessionBody.session).not.toHaveProperty("token");

  const signedUp = await signUp(newAddress("jeton-inscription"));
  expect((await signedUp.json()) as Record<string, unknown>).not.toHaveProperty("token");

  for (const [path, body] of [
    ["/api/auth/list-sessions", undefined],
    ["/api/auth/revoke-session", { token: "x" }],
    ["/api/auth/revoke-sessions", {}],
    ["/api/auth/revoke-other-sessions", {}],
    ["/api/auth/get-access-token", { providerId: "google" }],
    ["/api/auth/refresh-token", { providerId: "google" }],
    ["/api/auth/account-info", undefined],
    ["/api/auth/verify-password", { password: goodPassword }],
  ] as const) {
    const response = await call(path, { body, cookie });
    expect(response.status, path).toBe(404);
  }
});

test("Google ne se rattache jamais tout seul à un compte à mot de passe", async () => {
  const email = await verifiedAccount("google");
  const context = await getBetterAuth().$context;
  const result = await handleOAuthUserInfo(
    { context } as never,
    {
      userInfo: { id: `g-${run}`, email, emailVerified: true, name: "Victime" },
      account: { providerId: "google", accountId: `g-${run}` },
    } as never,
  );
  expect(result.error).toBe("account not linked");

  const [user] = await getAuthDatabase()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email));
  const accounts = await getAuthDatabase()
    .select({ providerId: authAccounts.providerId })
    .from(authAccounts)
    .where(eq(authAccounts.userId, user!.id));
  expect(accounts).toEqual([{ providerId: "credential" }]);
});

test("change-password : 6e essai en une minute refusé", async () => {
  const email = await verifiedAccount("changement");
  const cookie = sessionCookie(await signIn(email));
  const statuses: number[] = [];
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await call("/api/auth/change-password", {
      cookie,
      body: { currentPassword: "Mauvais-Mot-De-Passe-1", newPassword: "Nouveau-Mot-2026-xx" },
    });
    statuses.push(response.status);
  }
  expect(statuses.slice(0, 5).every((status) => status !== 429)).toBe(true);
  expect(statuses[5]).toBe(429);
});

test("durée minimale identique : inscription et connexion, toutes branches", async () => {
  const existing = await verifiedAccount("duree");
  const pending = newAddress("duree-attente");
  await signUp(pending);
  const timed = async (request: () => Promise<Response>) => {
    const start = performance.now();
    await request();
    return performance.now() - start;
  };
  const durations = {
    newSignUp: await timed(() => signUp(newAddress("duree-neuf"))),
    existingSignUp: await timed(() => signUp(existing, "Autre-Mot-De-Passe-77")),
    unknownSignIn: await timed(() => signIn(newAddress("duree-inconnu"))),
    wrongPassword: await timed(() => signIn(existing, "Mauvais-Mot-De-Passe-1")),
    notVerified: await timed(() => signIn(pending)),
  };
  expect(AUTH_MIN_RESPONSE_MS).toBeGreaterThanOrEqual(400);
  for (const [branch, duration] of Object.entries(durations)) {
    expect(duration, branch).toBeGreaterThanOrEqual(AUTH_MIN_RESPONSE_MS - 5);
  }
});

test("durée minimale tenue même quand le traitement échoue", async () => {
  const spy = vi.spyOn(getBetterAuth(), "handler").mockRejectedValueOnce(new Error("panne"));
  try {
    const start = performance.now();
    await expect(signIn(newAddress("panne"))).rejects.toThrow("panne");
    expect(performance.now() - start).toBeGreaterThanOrEqual(AUTH_MIN_RESPONSE_MS - 5);
  } finally {
    spy.mockRestore();
  }
});

test("durée minimale identique : demande de réinitialisation, adresse connue ou non", async () => {
  const existing = await verifiedAccount("duree-oubli");
  for (const email of [existing, newAddress("duree-oubli-inconnu")]) {
    const start = performance.now();
    await call("/api/auth/request-password-reset", { body: { email } });
    expect(performance.now() - start, email).toBeGreaterThanOrEqual(AUTH_MIN_RESPONSE_MS - 5);
  }
});

test("réponse JSON illisible : rendue telle quelle", async () => {
  const spy = vi.spyOn(getBetterAuth(), "handler").mockResolvedValueOnce(
    new Response("{pas du json", {
      status: 500,
      headers: { "content-type": "application/json" },
    }),
  );
  try {
    const response = await call("/api/auth/get-session");
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("{pas du json");
  } finally {
    spy.mockRestore();
  }
});

test("le journal ne reçoit aucun saut de ligne venu du visiteur", async () => {
  const lines: string[] = [];
  const capture = (...args: unknown[]) => {
    lines.push(args.map((arg) => String(arg)).join(" "));
  };
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(capture),
  );
  try {
    const response = await signUp(newAddress("journal"), goodPassword, {
      callbackURL: "https://attaquant.example/\r\nFAUX JOURNAL\u2028ligne",
    });
    expect(response.status).toBe(403);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  expect(lines.some((line) => line.includes("FAUX JOURNAL"))).toBe(true);
  for (const line of lines) expect(line).not.toMatch(/[\r\n\u2028\u2029]/);
});
