// src/server/auth/admin.server.ts

import { notFound } from "@tanstack/react-router";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";

import {
  grantComplimentary,
  listComplimentary,
  parseGrant,
  parseRevoke,
  revokeComplimentary,
} from "../billing/complimentary.server";
import { adminAuditLog } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { proxiedIp } from "../security/client-ip.server";
import { getRateLimitStorage } from "../security/rate-limit.server";
import { getBetterAuth } from "./better-auth.server";
import { countUsers } from "./session.server";

/**
 * Espace admin à 4 portes, refus par défaut. Tout refus ressemble à une page
 * absente (404) pour ne pas révéler l'existence de l'admin.
 *   1. session valide ;  2. e-mail vérifié dans ADMIN_EMAILS (serveur seulement) ;
 *   3. double authentification activée ;  4. code TOTP saisi il y a moins de 10 min
 *      sur cette session (pour toute action sensible), chaque action journalisée.
 */

export const ADMIN_STEP_UP_MINUTES = 10;
const ADMIN_RULE = { window: 60, max: 20 };
const STEP_UP_RULE = { window: 600, max: 5 };

export type AdminGate = "listed" | "two-factor" | "recent";

export type AdminContext = {
  userId: string;
  sessionId: string;
  ip: string | null;
  twoFactorEnabled: boolean;
};

export function adminEmails(value = process.env.ADMIN_EMAILS): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

function hidden(): never {
  throw notFound();
}

async function audit(context: AdminContext, action: string, detail?: string): Promise<void> {
  await withUser(context.userId, (tx) =>
    tx.insert(adminAuditLog).values({
      actorId: context.userId,
      sessionId: context.sessionId,
      action,
      ipAddress: context.ip,
      detail,
    }),
  );
}

async function hasRecentStepUp(context: AdminContext): Promise<boolean> {
  const rows = await withUser(context.userId, (tx) =>
    tx
      .select({ id: adminAuditLog.id })
      .from(adminAuditLog)
      .where(
        and(
          eq(adminAuditLog.actorId, context.userId),
          eq(adminAuditLog.sessionId, context.sessionId),
          eq(adminAuditLog.action, "admin.step_up"),
          gt(adminAuditLog.createdAt, sql`now() - make_interval(mins => ${ADMIN_STEP_UP_MINUTES})`),
        ),
      )
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(1),
  );
  return rows.length > 0;
}

export async function requireAdmin(request: Request, gate: AdminGate): Promise<AdminContext> {
  const allowed = adminEmails();
  if (allowed.size === 0) hidden();

  // Porte 1 : session valide.
  const session = await getBetterAuth().api.getSession({ headers: request.headers });
  if (!session) hidden();
  const { user } = session;

  const limit = await getRateLimitStorage().consume(`admin:${user.id}`, ADMIN_RULE);
  if (!limit.allowed) hidden();

  // Porte 2 : e-mail vérifié et dans la liste.
  if (!user.emailVerified || !allowed.has(user.email.trim().toLowerCase())) hidden();

  const context: AdminContext = {
    userId: user.id,
    sessionId: session.session.id,
    ip: proxiedIp(request) ?? null,
    twoFactorEnabled: user.twoFactorEnabled === true,
  };
  if (gate === "listed") return context;

  // Porte 3 : double authentification activée.
  if (!context.twoFactorEnabled) hidden();
  if (gate === "two-factor") return context;

  // Porte 4 : code saisi récemment sur cette session.
  if (!(await hasRecentStepUp(context))) hidden();
  return context;
}

export async function getAdminStatusForRequest(request: Request) {
  const context = await requireAdmin(request, "listed");
  return {
    twoFactorEnabled: context.twoFactorEnabled,
    recent: context.twoFactorEnabled && (await hasRecentStepUp(context)),
  };
}

const StepUpInput = z.strictObject({ code: z.string().trim().min(6).max(32) });

export function parseStepUp(data: unknown): z.infer<typeof StepUpInput> {
  const result = StepUpInput.safeParse(data);
  if (!result.success) throw new Error("Code invalide.");
  return result.data;
}

/** Porte 4 : un code de l'application (6 chiffres) ou un code de secours. */
export async function adminStepUpForRequest(
  request: Request,
  input: unknown,
): Promise<{ ok: true }> {
  if (!isSameOriginRequest(request)) hidden();
  const context = await requireAdmin(request, "two-factor");
  // Lu après les portes : un non-admin ne voit que le 404.
  const { code } = parseStepUp(input);
  const limit = await getRateLimitStorage().consume(
    `admin-step-up:${context.userId}`,
    STEP_UP_RULE,
  );
  if (!limit.allowed) throw new Error("Trop de tentatives. Réessayez dans quelques minutes.");

  const auth = getBetterAuth();
  const headers = request.headers;
  const verified = await (
    /^\d{6}$/.test(code)
      ? auth.api.verifyTOTP({ headers, body: { code } })
      : auth.api.verifyBackupCode({ headers, body: { code, disableSession: true } })
  ).then(
    () => true,
    () => false,
  );
  await audit(context, verified ? "admin.step_up" : "admin.step_up_failed");
  if (!verified) throw new Error("Code invalide.");
  return { ok: true };
}

/**
 * Toute action admin sensible passe par ici : 4 portes, puis lecture des entrées
 * (après les portes : un non-admin ne voit que le 404), journal, puis l'action.
 */
export async function runAdminAction<T, I = undefined>(
  request: Request,
  action: string,
  work: (input: I, context: AdminContext) => Promise<T>,
  prepare?: () => { input: I; detail: string },
): Promise<T> {
  if (!isSameOriginRequest(request)) hidden();
  const context = await requireAdmin(request, "recent");
  const prepared = prepare?.();
  await audit(context, action, prepared?.detail);
  return work(prepared?.input as I, context);
}

export async function getAdminOverviewForRequest(request: Request) {
  return runAdminAction(request, "admin.overview", async () => ({ users: await countUsers() }));
}

export async function grantComplimentaryForRequest(request: Request, data: unknown) {
  return runAdminAction(
    request,
    "admin.access.grant",
    async (input, context) => {
      await grantComplimentary(input, context.userId);
      // Neutre : ne dit pas si le compte existe.
      return { message: "Demande traitée : si ce compte existe, son accès est offert." };
    },
    () => {
      const input = parseGrant(data);
      return { input, detail: `${input.email} ${input.duration}` };
    },
  );
}

export async function revokeComplimentaryForRequest(request: Request, data: unknown) {
  return runAdminAction(
    request,
    "admin.access.revoke",
    async ({ email }) => {
      await revokeComplimentary(email);
      return { ok: true as const };
    },
    () => {
      const input = parseRevoke(data);
      return { input, detail: input.email };
    },
  );
}

export async function listComplimentaryForRequest(request: Request) {
  return runAdminAction(request, "admin.access.list", () => listComplimentary());
}
