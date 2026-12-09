// src/server/security/ai-quota.test.ts

import { describe, expect, test, vi } from "vitest";

import { AI_QUOTA_RULES, consumeAiQuota, currentAiQuotaRules } from "./ai-quota.server";
import type { BetterAuthRateLimitStorage } from "./rate-limit.server";

function memoryStorage(): BetterAuthRateLimitStorage & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  return {
    counts,
    async consume(key, rule) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return count <= rule.max
        ? { allowed: true, retryAfter: null }
        : { allowed: false, retryAfter: rule.window };
    },
  };
}

describe("consumeAiQuota", () => {
  test("limites : 10 par minute et 100 par jour", () => {
    expect(AI_QUOTA_RULES).toEqual([
      { name: "minute", window: 60, max: 10 },
      { name: "jour", window: 86_400, max: 100 },
    ]);
  });

  test("autorise 10 générations par minute puis refuse la onzième", async () => {
    const storage = memoryStorage();
    for (let i = 0; i < 10; i += 1) {
      await expect(consumeAiQuota("u1", storage)).resolves.toBeNull();
    }
    await expect(consumeAiQuota("u1", storage)).resolves.toBe(60);
  });

  test("compte séparément chaque utilisateur", async () => {
    const storage = memoryStorage();
    for (let i = 0; i < 10; i += 1) await consumeAiQuota("u1", storage);
    await expect(consumeAiQuota("u2", storage)).resolves.toBeNull();
  });

  test("refuse au-delà de 100 par jour", async () => {
    const storage = memoryStorage();
    storage.counts.set("ai:jour:u1", 100);
    await expect(consumeAiQuota("u1", storage)).resolves.toBe(86_400);
  });

  test("un refus à la minute ne consomme pas le quota du jour", async () => {
    const storage = memoryStorage();
    storage.counts.set("ai:minute:u1", 10);
    await consumeAiQuota("u1", storage);
    expect(storage.counts.has("ai:jour:u1")).toBe(false);
  });

  test("bêta : plafond du jour à 30 par défaut, configurable", async () => {
    vi.stubEnv("BETA_MODE", "true");
    try {
      expect(currentAiQuotaRules()).toEqual([
        { name: "minute", window: 60, max: 10 },
        { name: "jour", window: 86_400, max: 30 },
      ]);
      const storage = memoryStorage();
      storage.counts.set("ai:jour:u1", 30);
      await expect(consumeAiQuota("u1", storage)).resolves.toBe(86_400);
      vi.stubEnv("BETA_AI_DAILY_LIMIT", "50");
      await expect(consumeAiQuota("u1", storage)).resolves.toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("refuse quand le stockage refuse (Redis injoignable)", async () => {
    const storage: BetterAuthRateLimitStorage = {
      consume: vi.fn(async (_key, rule) => ({ allowed: false, retryAfter: rule.window })),
    };
    await expect(consumeAiQuota("u1", storage)).resolves.toBe(60);
  });
});
