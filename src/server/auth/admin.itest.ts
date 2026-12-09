// src/server/auth/admin.itest.ts

import "dotenv/config";
import { createHmac, randomUUID } from "node:crypto";
import { isNotFound } from "@tanstack/react-router";
import { eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { hashPassword } from "better-auth/crypto";

import { hasPaidAccess } from "../billing/access.server";
import { handleBillingStatus } from "../billing/stripe.server";
import { adminAuditLog, complimentaryAccess, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  adminStepUpForRequest,
  getAdminOverviewForRequest,
  getAdminStatusForRequest,
  grantComplimentaryForRequest,
  listAdminJournalForRequest,
  listComplimentaryForRequest,
  revokeComplimentaryForRequest,
} from "./admin.server";
import { getBetterAuth, handleBetterAuthRequest } from "./better-auth.server";

vi.setConfig({ testTimeout: 40_000 });

const run = randomUUID().slice(0, 8);
const password = "Admin-Cheval-Pile-42";
const created: string[] = [];

function origin(): string {
  return new URL(process.env.APP_URL!).origin;
}

function call(path: string, cookie: string, body?: unknown): Promise<Response> {
  const headers = new Headers({ origin: origin(), cookie });
  if (body !== undefined) headers.set("content-type", "application/json");
  return handleBetterAuthRequest(
    new Request(new URL(path, origin()), {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    "203.0.113.20",
  );
}

function sessionCookie(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("better-auth.session_token="));
  if (!cookie) throw new Error("No session cookie.");
  return cookie.split(";")[0]!;
}

/** Requête d'une fonction serveur admin (même origine, cookie de session). */
function adminRequest(cookie?: string): Request {
  const headers = new Headers({ origin: origin() });
  if (cookie) headers.set("cookie", cookie);
  return new Request(new URL("/_serverFn/admin", origin()), { method: "POST", headers });
}

async function account(label: string): Promise<{ email: string; id: string; cookie: string }> {
  const email = `${label}-${run}@test.localhost`;
  const ctx = await getBetterAuth().$context;
  const user = await ctx.internalAdapter.createUser(
    { email, name: "Admin", emailVerified: true },
    { method: "email-password" },
  );
  created.push(user.id);
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await hashPassword(password),
  });
  const signedIn = await call("/api/auth/sign-in/email", "", { email, password });
  expect(signedIn.status).toBe(200);
  return { email, id: user.id, cookie: sessionCookie(signedIn) };
}

function base32(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of value.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => parseInt(byte, 2)));
}

function totp(uri: string): string {
  const secret = new URL(uri).searchParams.get("secret")!;
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hmac = createHmac("sha1", base32(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const value = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(value).padStart(6, "0");
}

/** Active la 2FA comme l'écran admin : mot de passe, puis premier code. Renvoie la nouvelle session. */
async function enableTwoFactor(cookie: string) {
  const enabled = await call("/api/auth/two-factor/enable", cookie, { password });
  expect(enabled.status).toBe(200);
  const { totpURI, backupCodes } = (await enabled.json()) as {
    totpURI: string;
    backupCodes: string[];
  };
  const verified = await call("/api/auth/two-factor/verify-totp", cookie, { code: totp(totpURI) });
  expect(verified.status).toBe(200);
  return { cookie: sessionCookie(verified), totpURI, backupCodes };
}

async function refused(promise: Promise<unknown>): Promise<boolean> {
  return promise.then(
    () => false,
    (error) => isNotFound(error),
  );
}

async function auditOf(userId: string) {
  return withUser(userId, (tx) =>
    tx
      .select({ action: adminAuditLog.action, sessionId: adminAuditLog.sessionId })
      .from(adminAuditLog)
      .where(eq(adminAuditLog.actorId, userId)),
  );
}

// Aucun appel réseau : la vérification des mots de passe divulgués répond « inconnu ».
const realFetch = globalThis.fetch;
beforeAll(() => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input instanceof Request ? input.url : input).startsWith(
      "https://api.pwnedpasswords.com/",
    )
      ? Promise.resolve(new Response("", { status: 200 }))
      : realFetch(input, init),
  );
});

afterEach(() => vi.unstubAllEnvs());

afterAll(async () => {
  vi.unstubAllGlobals();
  if (created.length === 0) return;
  await getAuthDatabase().delete(users).where(inArray(users.id, created));
  // Seul le propriétaire de la base peut effacer le journal (lignes de test).
  const owner = postgres(process.env.MIGRATION_DATABASE_URL!, { max: 1 });
  await owner`delete from admin_audit_log where actor_id in ${owner(created)}`;
  await owner.end();
});

test("porte 1 : sans session, 404", async () => {
  vi.stubEnv("ADMIN_EMAILS", `quelquun-${run}@test.localhost`);
  expect(await refused(getAdminStatusForRequest(adminRequest()))).toBe(true);
  expect(await refused(getAdminOverviewForRequest(adminRequest()))).toBe(true);
});

test("porte 2 : session valide mais e-mail hors liste, 404 ; liste vide, 404 pour tous", async () => {
  const intruder = await account("intrus");
  vi.stubEnv("ADMIN_EMAILS", `autre-${run}@test.localhost`);
  expect(await refused(getAdminStatusForRequest(adminRequest(intruder.cookie)))).toBe(true);
  expect(
    await refused(adminStepUpForRequest(adminRequest(intruder.cookie), { code: "123456" })),
  ).toBe(true);
  expect(await refused(getAdminOverviewForRequest(adminRequest(intruder.cookie)))).toBe(true);

  vi.stubEnv("ADMIN_EMAILS", "");
  expect(await refused(getAdminStatusForRequest(adminRequest(intruder.cookie)))).toBe(true);
  expect(await auditOf(intruder.id)).toEqual([]);
});

test("porte 3 : admin listé sans double authentification, actions refusées", async () => {
  const admin = await account("sans2fa");
  vi.stubEnv("ADMIN_EMAILS", ` ${admin.email.toUpperCase()} , autre@test.localhost`);
  await expect(getAdminStatusForRequest(adminRequest(admin.cookie))).resolves.toEqual({
    twoFactorEnabled: false,
    recent: false,
  });
  expect(await refused(adminStepUpForRequest(adminRequest(admin.cookie), { code: "123456" }))).toBe(
    true,
  );
  expect(await refused(getAdminOverviewForRequest(adminRequest(admin.cookie)))).toBe(true);
});

test("porte 4 : 2FA active mais pas de code récent, refus ; mauvais code journalisé", async () => {
  const admin = await account("sansreauth");
  vi.stubEnv("ADMIN_EMAILS", admin.email);
  const { cookie } = await enableTwoFactor(admin.cookie);

  await expect(getAdminStatusForRequest(adminRequest(cookie))).resolves.toEqual({
    twoFactorEnabled: true,
    recent: false,
  });
  expect(await refused(getAdminOverviewForRequest(adminRequest(cookie)))).toBe(true);
  await expect(adminStepUpForRequest(adminRequest(cookie), { code: "000000" })).rejects.toThrow(
    "Code invalide.",
  );
  expect(await refused(getAdminOverviewForRequest(adminRequest(cookie)))).toBe(true);
  expect((await auditOf(admin.id)).map((row) => row.action)).toEqual(["admin.step_up_failed"]);
});

test("admin complet : code récent, action acceptée et journalisée ; une autre session doit refaire le code", async () => {
  const admin = await account("complet");
  vi.stubEnv("ADMIN_EMAILS", admin.email);
  const { cookie, totpURI, backupCodes } = await enableTwoFactor(admin.cookie);
  const code = totp(totpURI);

  await expect(adminStepUpForRequest(adminRequest(cookie), { code })).resolves.toEqual({
    ok: true,
  });
  await expect(getAdminStatusForRequest(adminRequest(cookie))).resolves.toEqual({
    twoFactorEnabled: true,
    recent: true,
  });
  const overview = await getAdminOverviewForRequest(adminRequest(cookie));
  expect(overview.users).toBeGreaterThan(0);
  expect((await auditOf(admin.id)).map((row) => row.action)).toEqual([
    "admin.step_up",
    "admin.overview",
  ]);

  // Autre origine : refus.
  const foreign = new Request(new URL("/_serverFn/admin", origin()), {
    method: "POST",
    headers: { origin: "https://evil.example", cookie },
  });
  expect(await refused(getAdminOverviewForRequest(foreign))).toBe(true);

  // Code de l'application rejoué (même dans la fenêtre de 30 s) : refusé.
  await expect(adminStepUpForRequest(adminRequest(cookie), { code })).rejects.toThrow(
    "Code invalide.",
  );

  // Journal : ses propres actions, sans l'empreinte du code.
  const journal = await listAdminJournalForRequest(adminRequest(cookie));
  expect(journal[0]?.action).toBe("admin.journal.list");
  expect(journal.every((row) => !row.detail?.startsWith("totp:"))).toBe(true);

  // Code de secours : accepté une seule fois.
  await expect(
    adminStepUpForRequest(adminRequest(cookie), { code: backupCodes[0]! }),
  ).resolves.toEqual({ ok: true });
  await expect(
    adminStepUpForRequest(adminRequest(cookie), { code: backupCodes[0]! }),
  ).rejects.toThrow("Code invalide.");
});

test("journal admin : lc_app ne peut ni modifier, ni effacer, ni écrire au nom d'un autre", async () => {
  const admin = await account("journal");
  await withUser(admin.id, (tx) =>
    tx.insert(adminAuditLog).values({ actorId: admin.id, action: "test.entry" }),
  );
  await expect(
    withUser(admin.id, (tx) =>
      tx
        .update(adminAuditLog)
        .set({ action: "falsifie" })
        .where(eq(adminAuditLog.actorId, admin.id)),
    ),
  ).rejects.toThrow();
  await expect(
    withUser(admin.id, (tx) => tx.delete(adminAuditLog).where(eq(adminAuditLog.actorId, admin.id))),
  ).rejects.toThrow();
  await expect(
    withUser(admin.id, (tx) =>
      tx.insert(adminAuditLog).values({ actorId: randomUUID(), action: "test.autre" }),
    ),
  ).rejects.toThrow();
  expect((await auditOf(admin.id)).map((row) => row.action)).toEqual(["test.entry"]);

  // Date imposée par la base : une date choisie par l'application est ignorée.
  const [stamped] = await withUser(admin.id, (tx) =>
    tx
      .insert(adminAuditLog)
      .values({
        actorId: admin.id,
        action: "test.postdate",
        createdAt: new Date(Date.now() + 3_600_000),
      })
      .returning({ createdAt: adminAuditLog.createdAt }),
  );
  expect(stamped!.createdAt.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
});

test("changer de mot de passe ferme les autres sessions, même si le client demande le contraire", async () => {
  const user = await account("changement");
  const other = await call("/api/auth/sign-in/email", "", { email: user.email, password });
  const otherCookie = sessionCookie(other);
  const changed = await call("/api/auth/change-password", user.cookie, {
    currentPassword: password,
    newPassword: "Nouveau-Cheval-Pile-2026",
    revokeOtherSessions: false,
  });
  expect(changed.status).toBe(200);
  const session = await call("/api/auth/get-session", otherCookie);
  expect(await session.json()).toBeNull();
});

test("export RGPD : moyens de connexion sans jeton ni mot de passe", async () => {
  const user = await account("export");
  const { exportUserData } = await import("../account/privacy.server");
  const data = await exportUserData(user.id);
  expect(data.signInMethods).toEqual([
    { provider: "credential", createdAt: expect.any(Date), updatedAt: expect.any(Date) },
  ]);
  expect(JSON.stringify(data)).not.toContain("password");
});

// --- Accès offert ---

/** Accès payant vu comme en production sans Stripe : seul un accès offert ouvre. */
async function paidInProduction(userId: string): Promise<boolean> {
  const env = process.env.NODE_ENV;
  vi.stubEnv("STRIPE_SECRET_KEY", "");
  vi.stubEnv("NODE_ENV", "production");
  try {
    return await hasPaidAccess(userId);
  } finally {
    vi.stubEnv("NODE_ENV", env);
  }
}

async function billingStatus(cookie: string) {
  const response = await handleBillingStatus(
    new Request(new URL("/api/billing/status", origin()), { headers: { cookie } }),
  );
  return (await response.json()) as { complimentaryUntil: string | null };
}

const offeredRow = (userId: string) =>
  getAuthDatabase()
    .select({ until: complimentaryAccess.until })
    .from(complimentaryAccess)
    .where(eq(complimentaryAccess.userId, userId));

test("accès offert : un non-admin ne peut ni offrir, ni lister, ni retirer, ni écrire en base", async () => {
  const intruder = await account("offre-intrus");
  const other = await account("offre-autre");
  vi.stubEnv("ADMIN_EMAILS", `autre-${run}@test.localhost`);
  const grant = { email: intruder.email, duration: "forever" };
  expect(await refused(grantComplimentaryForRequest(adminRequest(intruder.cookie), grant))).toBe(
    true,
  );
  expect(await refused(listComplimentaryForRequest(adminRequest(intruder.cookie)))).toBe(true);
  expect(
    await refused(
      revokeComplimentaryForRequest(adminRequest(intruder.cookie), { email: other.email }),
    ),
  ).toBe(true);

  // Directement sous lc_app : ni écriture, ni lecture de la ligne d'un autre.
  const values = { until: new Date("9999-12-31"), grantedBy: intruder.id };
  await expect(
    withUser(intruder.id, (tx) =>
      tx.insert(complimentaryAccess).values({ userId: intruder.id, ...values }),
    ),
  ).rejects.toThrow();
  await getAuthDatabase()
    .insert(complimentaryAccess)
    .values({ userId: other.id, ...values });
  const seen = await withUser(intruder.id, (tx) =>
    tx
      .select({ until: complimentaryAccess.until })
      .from(complimentaryAccess)
      .where(eq(complimentaryAccess.userId, other.id)),
  );
  expect(seen).toEqual([]);
  await expect(
    withUser(other.id, (tx) =>
      tx.update(complimentaryAccess).set({ until: new Date("9999-12-31") }),
    ),
  ).rejects.toThrow();
  await expect(
    withUser(other.id, (tx) =>
      tx.delete(complimentaryAccess).where(eq(complimentaryAccess.userId, other.id)),
    ),
  ).rejects.toThrow();
  // granted_by (identifiant de l'admin) n'est pas lisible par le titulaire.
  await expect(
    withUser(other.id, (tx) =>
      tx.select({ by: complimentaryAccess.grantedBy }).from(complimentaryAccess),
    ),
  ).rejects.toThrow();
  expect(await paidInProduction(intruder.id)).toBe(false);
  expect(await paidInProduction(other.id)).toBe(true);
});

test("accès offert : offrir, prolonger, expirer, retirer, journal, export, suppression", async () => {
  const admin = await account("offre-admin");
  const target = await account("offre-cible");
  vi.stubEnv("ADMIN_EMAILS", admin.email);
  const { cookie, totpURI } = await enableTwoFactor(admin.cookie);
  await adminStepUpForRequest(adminRequest(cookie), { code: totp(totpURI) });
  const request = () => adminRequest(cookie);

  expect(await paidInProduction(target.id)).toBe(false);
  expect((await billingStatus(target.cookie)).complimentaryUntil).toBeNull();

  // Entrées validées après les portes.
  await expect(
    grantComplimentaryForRequest(request(), { email: target.email, duration: "10y" }),
  ).rejects.toThrow("Données invalides.");

  const granted = await grantComplimentaryForRequest(request(), {
    email: target.email.toUpperCase(),
    duration: "1m",
    reason: "Testeur",
  });
  // Compte inexistant : même réponse, aucune ligne.
  const missing = await grantComplimentaryForRequest(request(), {
    email: `absent-${run}@test.localhost`,
    duration: "1y",
  });
  expect(missing).toEqual(granted);
  expect(await paidInProduction(target.id)).toBe(true);
  const until = (await billingStatus(target.cookie)).complimentaryUntil;
  expect(new Date(until!).getTime()).toBeGreaterThan(Date.now() + 27 * 86_400_000);

  const listed = await listComplimentaryForRequest(request());
  expect(listed).toContainEqual({
    email: target.email,
    until: expect.any(Date),
    reason: "Testeur",
  });

  // Prolonger = ré-offrir : la date est remplacée.
  await grantComplimentaryForRequest(request(), { email: target.email, duration: "forever" });
  expect((await offeredRow(target.id))[0]!.until.getUTCFullYear()).toBe(9999);

  const { exportUserData } = await import("../account/privacy.server");
  const exported = await exportUserData(target.id);
  expect(exported.complimentaryAccess).toEqual([
    { until: expect.any(Date), reason: null, createdAt: expect.any(Date) },
  ]);

  // Expiré : fermé, et le statut ne l'affiche plus.
  await getAuthDatabase()
    .update(complimentaryAccess)
    .set({ until: new Date(Date.now() - 1000) })
    .where(eq(complimentaryAccess.userId, target.id));
  expect(await paidInProduction(target.id)).toBe(false);
  expect((await billingStatus(target.cookie)).complimentaryUntil).toBeNull();
  expect((await listComplimentaryForRequest(request())).map((row) => row.email)).not.toContain(
    target.email,
  );

  // Retirer : fermé.
  await grantComplimentaryForRequest(request(), { email: target.email, duration: "3m" });
  expect(await paidInProduction(target.id)).toBe(true);
  await revokeComplimentaryForRequest(request(), { email: target.email });
  expect(await paidInProduction(target.id)).toBe(false);
  expect(await offeredRow(target.id)).toEqual([]);

  // Journal : e-mail ciblé et durée.
  const journal = await withUser(admin.id, (tx) =>
    tx
      .select({ action: adminAuditLog.action, detail: adminAuditLog.detail })
      .from(adminAuditLog)
      .where(eq(adminAuditLog.actorId, admin.id)),
  );
  expect(journal).toEqual(
    expect.arrayContaining([
      { action: "admin.access.grant", detail: `${target.email} 1m` },
      { action: "admin.access.grant", detail: `absent-${run}@test.localhost 1y` },
      { action: "admin.access.grant", detail: `${target.email} forever` },
      { action: "admin.access.revoke", detail: target.email },
      { action: "admin.access.list", detail: null },
    ]),
  );
  expect(journal.some((row) => row.detail?.includes("10y"))).toBe(false);

  // Suppression du compte : la ligne part avec lui.
  await grantComplimentaryForRequest(request(), { email: target.email, duration: "1y" });
  const { deleteUserAccount } = await import("../account/privacy.server");
  await deleteUserAccount(target.id);
  expect(await offeredRow(target.id)).toEqual([]);
});
