// src/server/crypto/secret-box.server.test.ts

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { openSecret, sealSecret } from "./secret-box.server";

const plain = "sk-ant-api03-TRES-SECRET-1234";
const context = "11111111-1111-4111-8111-111111111111:Anthropic";

beforeEach(() => vi.stubEnv("API_KEY_ENCRYPTION_KEY", "ab".repeat(32)));
afterEach(() => vi.unstubAllEnvs());

function failure(work: () => unknown): Error {
  try {
    work();
  } catch (error) {
    return error as Error;
  }
  throw new Error("L'appel aurait dû échouer.");
}

describe("sealSecret / openSecret", () => {
  test("rend le texte d'origine avec le même contexte", () => {
    expect(openSecret(sealSecret(plain, context), context)).toBe(plain);
  });

  test("le chiffré ne contient pas le texte et change à chaque appel", () => {
    const first = sealSecret(plain, context);
    const second = sealSecret(plain, context);
    expect(first).not.toBe(second);
    for (const sealed of [first, second]) {
      expect(sealed).not.toContain(plain);
      expect(sealed).not.toContain("TRES-SECRET");
      expect(sealed.startsWith("v1.")).toBe(true);
    }
  });

  test("refuse un autre contexte sans rien révéler", () => {
    const sealed = sealSecret(plain, context);
    const error = failure(() =>
      openSecret(sealed, "22222222-2222-4222-8222-222222222222:Anthropic"),
    );
    expect(error.message).toBe("Secret illisible.");
    expect(error.message).not.toContain(plain);
    expect(() => openSecret(sealed, "11111111-1111-4111-8111-111111111111:OpenAI")).toThrow(
      "Secret illisible.",
    );
  });

  test("refuse un chiffré modifié ou mal formé", () => {
    const sealed = sealSecret(plain, context);
    const parts = sealed.split(".");
    const flipped = parts[3]!.startsWith("A") ? `B${parts[3]!.slice(1)}` : `A${parts[3]!.slice(1)}`;
    for (const bad of [
      [parts[0], parts[1], parts[2], flipped].join("."),
      `v2.${parts.slice(1).join(".")}`,
      parts.slice(0, 3).join("."),
      `${sealed}.extra`,
      [parts[0], parts[1], parts[2]!.slice(0, 6), parts[3]].join("."),
      "",
    ]) {
      expect(() => openSecret(bad, context)).toThrow("Secret illisible.");
    }
  });

  test("une autre clé maître ne déchiffre pas", () => {
    const sealed = sealSecret(plain, context);
    vi.stubEnv("API_KEY_ENCRYPTION_KEY", "cd".repeat(32));
    expect(() => openSecret(sealed, context)).toThrow("Secret illisible.");
  });

  test("clé maître absente ou invalide : erreur qui ne montre pas la valeur", () => {
    for (const value of ["", "trop-courte", "zz".repeat(32)]) {
      vi.stubEnv("API_KEY_ENCRYPTION_KEY", value);
      const error = failure(() => sealSecret(plain, context));
      expect(error.message).toMatch(/API_KEY_ENCRYPTION_KEY/);
      if (value) expect(error.message).not.toContain(value);
    }
  });

  test("contexte vide refusé", () => {
    expect(() => sealSecret(plain, "")).toThrow();
    expect(() => openSecret(sealSecret(plain, context), "")).toThrow();
  });
});
