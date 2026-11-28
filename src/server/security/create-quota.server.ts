// src/server/security/create-quota.server.ts

import { createRedisRateLimitStorage, type BetterAuthRateLimitStorage } from "./rate-limit.server";
import { getRedis } from "./redis.server";

export const CREATE_QUOTA_RULE = { window: 60, max: 60 } as const;

let defaultStorage: BetterAuthRateLimitStorage | undefined;

function redisStorage(): BetterAuthRateLimitStorage {
  defaultStorage ??= createRedisRateLimitStorage(getRedis());
  return defaultStorage;
}

export async function assertCreateQuota(
  kind: "prospects" | "entreprises",
  userId: string,
  storage: BetterAuthRateLimitStorage = redisStorage(),
): Promise<void> {
  const result = await storage.consume(`creation:${kind}:${userId}`, CREATE_QUOTA_RULE);
  if (result.allowed) return;
  const retryAfter = result.retryAfter ?? CREATE_QUOTA_RULE.window;
  throw new Error(`Trop de créations. Réessayez dans ${retryAfter} s.`);
}
