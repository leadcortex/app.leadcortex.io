// src/server/security/create-quota.test.ts

import { describe, expect, test, vi } from "vitest";

import { assertCreateQuota, CREATE_QUOTA_RULE } from "./create-quota.server";
import type { BetterAuthRateLimitStorage } from "./rate-limit.server";

function memoryStorage(): BetterAuthRateLimitStorage {
  const counts = new Map<string, number>();
  return {
    async consume(key, rule) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return count <= rule.max
        ? { allowed: true, retryAfter: null }
        : { allowed: false, retryAfter: rule.window };
    },
  };
}

describe("assertCreateQuota", () => {
  test("limite : 60 créations par minute", () => {
    expect(CREATE_QUOTA_RULE).toEqual({ window: 60, max: 60 });
  });

  test("autorise 60 créations puis refuse, par utilisateur et par type", async () => {
    const storage = memoryStorage();
    for (let i = 0; i < 60; i += 1) await assertCreateQuota("prospects", "u1", storage);
    await expect(assertCreateQuota("prospects", "u1", storage)).rejects.toThrow(
      "Trop de créations. Réessayez dans 60 s.",
    );
    await expect(assertCreateQuota("prospects", "u2", storage)).resolves.toBeUndefined();
    await expect(assertCreateQuota("entreprises", "u1", storage)).resolves.toBeUndefined();
  });

  test("refuse quand le stockage refuse (Redis injoignable)", async () => {
    const storage: BetterAuthRateLimitStorage = {
      consume: vi.fn(async (_key, rule) => ({ allowed: false, retryAfter: rule.window })),
    };
    await expect(assertCreateQuota("prospects", "u1", storage)).rejects.toThrow(
      "Trop de créations.",
    );
  });
});
