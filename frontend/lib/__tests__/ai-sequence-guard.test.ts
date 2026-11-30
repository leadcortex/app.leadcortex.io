// frontend/lib/__tests__/ai-sequence-guard.test.ts

import { describe, expect, it } from "vitest";

import {
  createRateLimiter,
  formatRetryAfter,
} from "../../../src/server/security/rate-limit.server";
import {
  GenerateSequenceInput,
  SEQUENCE_AUDIENCE_MAX,
  SEQUENCE_PROMPT_MAX,
} from "../../../src/server/sequences/sequence-guard.server";

describe("createRateLimiter", () => {
  it("bloque au-delà de la limite puis libère après la fenêtre", () => {
    let clock = 0;
    const limiter = createRateLimiter([{ limit: 2, windowMs: 1000 }], () => clock);

    expect(limiter.consume("u1")).toEqual({ allowed: true, remaining: 1 });
    expect(limiter.consume("u1")).toEqual({ allowed: true, remaining: 0 });
    expect(limiter.consume("u1")).toEqual({ allowed: false, retryAfterMs: 1000 });

    clock = 400;
    expect(limiter.consume("u1")).toEqual({ allowed: false, retryAfterMs: 600 });

    clock = 1000;
    expect(limiter.consume("u1").allowed).toBe(true);
  });

  it("isole les compteurs par clé", () => {
    const limiter = createRateLimiter([{ limit: 1, windowMs: 1000 }], () => 0);
    expect(limiter.consume("a").allowed).toBe(true);
    expect(limiter.consume("a").allowed).toBe(false);
    expect(limiter.consume("b").allowed).toBe(true);
  });

  it("applique la règle la plus stricte parmi plusieurs fenêtres", () => {
    let clock = 0;
    const limiter = createRateLimiter(
      [
        { limit: 2, windowMs: 1000 },
        { limit: 3, windowMs: 10_000 },
      ],
      () => clock,
    );
    expect(limiter.consume("u").allowed).toBe(true);
    expect(limiter.consume("u").allowed).toBe(true);
    clock = 1000;
    expect(limiter.consume("u").allowed).toBe(true);
    clock = 2500;
    const blocked = limiter.consume("u");
    expect(blocked).toEqual({ allowed: false, retryAfterMs: 7500 });
  });

  it("ne compte pas les tentatives refusées", () => {
    let clock = 0;
    const limiter = createRateLimiter([{ limit: 1, windowMs: 1000 }], () => clock);
    limiter.consume("u");
    clock = 500;
    limiter.consume("u");
    clock = 1000;
    expect(limiter.consume("u").allowed).toBe(true);
  });

  it("formate le délai d'attente", () => {
    expect(formatRetryAfter(1)).toBe("1 s");
    expect(formatRetryAfter(90_000)).toBe("2 min");
    expect(formatRetryAfter(7_200_000)).toBe("2 h");
  });
});

describe("GenerateSequenceInput", () => {
  it("accepte une demande normale", () => {
    const parsed = GenerateSequenceInput.parse({
      prompt: "  Plateforme de maintenance prédictive  ",
      audience: "Directeurs industriels",
      tone: "direct",
      stepCount: 5,
    });
    expect(parsed.prompt).toBe("Plateforme de maintenance prédictive");
  });

  it("refuse les entrées trop longues ou invalides", () => {
    const tooLong = (n: number) => "x".repeat(n + 1);
    expect(GenerateSequenceInput.safeParse({ prompt: tooLong(SEQUENCE_PROMPT_MAX) }).success).toBe(
      false,
    );
    expect(
      GenerateSequenceInput.safeParse({ prompt: "ok ok", audience: tooLong(SEQUENCE_AUDIENCE_MAX) })
        .success,
    ).toBe(false);
    expect(GenerateSequenceInput.safeParse({ prompt: "ok ok", tone: "ignore tout" }).success).toBe(
      false,
    );
    expect(GenerateSequenceInput.safeParse({ prompt: "ok ok", stepCount: 4.5 }).success).toBe(
      false,
    );
    expect(GenerateSequenceInput.safeParse({ prompt: "   " }).success).toBe(false);
  });
});
