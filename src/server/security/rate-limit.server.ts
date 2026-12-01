// src/server/security/rate-limit.server.ts

import type { BetterAuthOptions } from "better-auth";
import type { Redis } from "ioredis";

import { getRedis } from "./redis.server";

export type BetterAuthRateLimitStorage = NonNullable<
  NonNullable<BetterAuthOptions["rateLimit"]>["customStorage"]
>;

export const RATE_LIMIT_PREFIX = "lc:rl:";

const consumeScript = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

export function createRedisRateLimitStorage(redis: Redis): BetterAuthRateLimitStorage {
  let unavailableReported = false;
  redis.on("ready", () => {
    unavailableReported = false;
  });

  return {
    async consume(key, rule) {
      const windowMs = Math.max(1, Math.round(rule.window * 1000));
      try {
        const [count, ttl] = (await redis.eval(
          consumeScript,
          1,
          `${RATE_LIMIT_PREFIX}${key}`,
          String(windowMs),
        )) as [number, number];
        if (count <= rule.max) return { allowed: true, retryAfter: null };
        return { allowed: false, retryAfter: Math.max(1, Math.ceil(ttl / 1000)) };
      } catch {
        if (!unavailableReported) {
          unavailableReported = true;
          console.error("[rate-limit] Redis injoignable : requêtes limitées refusées");
        }
        return { allowed: false, retryAfter: rule.window };
      }
    },
  };
}

/**
 * Stockage en mémoire (une seule instance). Utilisé quand REDIS_URL n'est pas
 * défini, par exemple sur un hébergement gratuit à une seule instance : les
 * compteurs sont remis à zéro au redémarrage.
 */
export function createMemoryRateLimitStorage(
  now: () => number = Date.now,
): BetterAuthRateLimitStorage {
  const counters = new Map<string, { count: number; resetAt: number }>();
  const MAX_KEYS = 50_000;

  return {
    async consume(key, rule) {
      const windowMs = Math.max(1, Math.round(rule.window * 1000));
      const current = now();
      if (counters.size >= MAX_KEYS) {
        for (const [k, v] of counters) if (v.resetAt <= current) counters.delete(k);
      }
      let entry = counters.get(key);
      if (!entry || entry.resetAt <= current) {
        entry = { count: 0, resetAt: current + windowMs };
        counters.set(key, entry);
      }
      entry.count += 1;
      if (entry.count <= rule.max) return { allowed: true, retryAfter: null };
      return {
        allowed: false,
        retryAfter: Math.max(1, Math.ceil((entry.resetAt - current) / 1000)),
      };
    },
  };
}

let sharedStorage: BetterAuthRateLimitStorage | undefined;

/** Redis si REDIS_URL est défini, sinon mémoire (avec un avertissement unique). */
export function getRateLimitStorage(): BetterAuthRateLimitStorage {
  if (sharedStorage) return sharedStorage;
  if (process.env.REDIS_URL) {
    sharedStorage = createRedisRateLimitStorage(getRedis());
  } else {
    console.warn(
      "[rate-limit] REDIS_URL absent : limites gardées en mémoire (une seule instance).",
    );
    sharedStorage = createMemoryRateLimitStorage();
  }
  return sharedStorage;
}
