// src/server/security/ai-quota.server.ts

import { assertPaidAccess } from "../billing/access.server";
import { betaAiDailyLimit, isBetaActive } from "../billing/beta.server";
import { getRateLimitStorage, type BetterAuthRateLimitStorage } from "./rate-limit.server";

export const AI_QUOTA_RULES = [
  { name: "minute", window: 60, max: 10 },
  { name: "jour", window: 86_400, max: 100 },
] as const;

/** Règles en vigueur : en bêta, le plafond du jour vient de BETA_AI_DAILY_LIMIT (défaut 30). */
export function currentAiQuotaRules(env: NodeJS.ProcessEnv = process.env) {
  if (!isBetaActive(env)) return AI_QUOTA_RULES;
  const daily = betaAiDailyLimit(env);
  return AI_QUOTA_RULES.map((rule) => (rule.name === "jour" ? { ...rule, max: daily } : rule));
}

export async function consumeAiQuota(
  userId: string,
  storage: BetterAuthRateLimitStorage = getRateLimitStorage(),
): Promise<number | null> {
  // Toute fonction IA passe par ici : sans abonnement (ni bêta), PaymentRequiredError.
  await assertPaidAccess(userId);
  for (const { name, window, max } of currentAiQuotaRules()) {
    const result = await storage.consume(`ai:${name}:${userId}`, { window, max });
    if (!result.allowed) return result.retryAfter ?? window;
  }
  return null;
}
