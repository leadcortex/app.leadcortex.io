// src/server/security/create-quota.server.ts

import { assertPaidAccess } from "../billing/access.server";
import { getRateLimitStorage, type BetterAuthRateLimitStorage } from "./rate-limit.server";

export const CREATE_QUOTA_RULE = { window: 60, max: 60 } as const;

export async function assertCreateQuota(
  kind:
    | "prospects"
    | "entreprises"
    | "imports-prospects"
    | "activites-prospects"
    | "listes-prospects"
    | "taches"
    | "affaires"
    | "sequences"
    | "inscriptions-sequences",
  userId: string,
  storage: BetterAuthRateLimitStorage = getRateLimitStorage(),
): Promise<void> {
  // Toute création passe par ici : sans abonnement, PaymentRequiredError.
  await assertPaidAccess(userId);
  const result = await storage.consume(`creation:${kind}:${userId}`, CREATE_QUOTA_RULE);
  if (result.allowed) return;
  const retryAfter = result.retryAfter ?? CREATE_QUOTA_RULE.window;
  throw new Error(`Trop de créations. Réessayez dans ${retryAfter} s.`);
}
