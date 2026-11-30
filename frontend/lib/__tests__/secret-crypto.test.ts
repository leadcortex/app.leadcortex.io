// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  apiKeyContext,
  decryptSecret,
  encryptSecret,
  isSecretEncryptionConfigured,
  needsReEncryption,
} from "@server/security/secret-crypto.server";

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);

describe("secret-crypto", () => {
  beforeEach(() => {
    process.env.API_KEYS_ENCRYPTION_KEY = KEY_A;
    delete process.env.API_KEYS_ENCRYPTION_KEY_PREVIOUS;
  });
  afterEach(() => {
    delete process.env.API_KEYS_ENCRYPTION_KEY;
    delete process.env.API_KEYS_ENCRYPTION_KEY_PREVIOUS;
  });

  it("chiffre sans laisser la clé en clair et la relit", () => {
    const ctx = apiKeyContext("user-1", "openai");
    const secret = "sk-test-1234567890abcdefghijkl";
    const enc = encryptSecret(secret, ctx);
    expect(enc).not.toContain(secret);
    expect(enc).not.toContain("abcdefghijkl");
    expect(decryptSecret(enc, ctx)).toBe(secret);
  });

  it("produit un chiffré différent à chaque fois (IV aléatoire)", () => {
    const ctx = apiKeyContext("user-1", "openai");
    expect(encryptSecret("same", ctx)).not.toBe(encryptSecret("same", ctx));
  });

  it("refuse un chiffré déplacé vers un autre utilisateur ou fournisseur", () => {
    const enc = encryptSecret("sk-secret", apiKeyContext("user-1", "openai"));
    expect(() => decryptSecret(enc, apiKeyContext("user-2", "openai"))).toThrow();
    expect(() => decryptSecret(enc, apiKeyContext("user-1", "groq"))).toThrow();
  });

  it("détecte une altération du chiffré", () => {
    const ctx = apiKeyContext("user-1", "openai");
    const parts = encryptSecret("sk-secret", ctx).split(".");
    const ct = Buffer.from(parts[4]!, "base64url");
    ct[0] = ct[0]! ^ 1;
    parts[4] = ct.toString("base64url");
    expect(() => decryptSecret(parts.join("."), ctx)).toThrow();
  });

  it("gère la rotation de la clé maîtresse", () => {
    const ctx = apiKeyContext("user-1", "mistral");
    const old = encryptSecret("secret-value", ctx);
    process.env.API_KEYS_ENCRYPTION_KEY = KEY_B;
    expect(() => decryptSecret(old, ctx)).toThrow();
    process.env.API_KEYS_ENCRYPTION_KEY_PREVIOUS = KEY_A;
    expect(decryptSecret(old, ctx)).toBe("secret-value");
    expect(needsReEncryption(old)).toBe(true);
    expect(needsReEncryption(encryptSecret("x", ctx))).toBe(false);
  });

  it("exige une clé maîtresse valide", () => {
    delete process.env.API_KEYS_ENCRYPTION_KEY;
    expect(isSecretEncryptionConfigured()).toBe(false);
    expect(() => encryptSecret("x", "c")).toThrow(/API_KEYS_ENCRYPTION_KEY/);
    process.env.API_KEYS_ENCRYPTION_KEY = "trop-courte";
    expect(isSecretEncryptionConfigured()).toBe(false);
  });
});
