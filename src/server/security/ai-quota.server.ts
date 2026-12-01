// src/server/security/ai-quota.server.ts

import { getRateLimitStorage, type BetterAuthRateLimitStorage } from "./rate-limit.server";

export const AI_QUOTA_RULES = [
  { name: "minute", window: 60, max: 10 },
  { name: "jour", window: 86_400, max: 100 },
] as const;

export async function consumeAiQuota(
  userId: string,
  storage: BetterAuthRateLimitStorage = getRateLimitStorage(),
): Promise<number | null> {
  for (const { name, window, max } of AI_QUOTA_RULES) {
    const result = await storage.consume(`ai:${name}:${userId}`, { window, max });
    if (!result.allowed) return result.retryAfter ?? window;
  }
  return null;
}
