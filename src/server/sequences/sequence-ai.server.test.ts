// src/server/sequences/sequence-ai.server.test.ts

import { afterEach, expect, test, vi } from "vitest";

import { generateSequenceWithAi } from "./sequence-ai.server";

vi.mock("ai", () => ({
  Output: { object: vi.fn() },
  generateText: vi.fn(async () => {
    throw Object.assign(new Error("secret-interne"), { name: "APICallError", statusCode: 401 });
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("une panne de l'IA ne révèle rien au client ni dans le journal", async () => {
  vi.stubEnv("LOVABLE_API_KEY", "cle-de-test");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  const result = await generateSequenceWithAi({ prompt: "des PME" });

  expect(result.source).toBe("fallback");
  expect(result.message).toBe("IA indisponible — trame générée localement.");
  expect(log.mock.calls).toEqual([["[sequence-ai] échec IA : APICallError 401"]]);
});
