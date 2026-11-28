// src/server/security/rate-limit.server.ts

import type { BetterAuthOptions } from "better-auth";
import type { Redis } from "ioredis";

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
