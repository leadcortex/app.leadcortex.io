// src/server/security/memory-rate-limit.test.ts

import { expect, test } from "vitest";

import { createMemoryRateLimitStorage } from "./rate-limit.server";

test("bloque au-delà du maximum puis repart après la fenêtre", async () => {
  let now = 0;
  const storage = createMemoryRateLimitStorage(() => now);
  const rule = { window: 60, max: 2 };
  expect((await storage.consume("k", rule)).allowed).toBe(true);
  expect((await storage.consume("k", rule)).allowed).toBe(true);
  const blocked = await storage.consume("k", rule);
  expect(blocked).toEqual({ allowed: false, retryAfter: 60 });
  expect((await storage.consume("autre", rule)).allowed).toBe(true);
  now = 60_000;
  expect((await storage.consume("k", rule)).allowed).toBe(true);
});
