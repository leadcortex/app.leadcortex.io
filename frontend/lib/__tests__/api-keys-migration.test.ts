// frontend/lib/__tests__/api-keys-migration.test.ts
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { migrateLocalApiKeys } from "@/lib/ai/migrate-local-api-keys";

const mocks = vi.hoisted(() => ({ listApiKeys: vi.fn(), saveApiKey: vi.fn() }));
vi.mock("@server/onboarding/onboarding.functions", () => mocks);

const STORAGE = "leadcortex_api_keys";
const key = (provider: string, apiKey: string, more: object = {}) => ({
  id: apiKey,
  provider,
  apiKey,
  ...more,
});

describe("migration des anciennes clés locales", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    mocks.listApiKeys.mockResolvedValue([]);
  });

  it("envoie la clé active la plus récente de chaque fournisseur, puis efface tout", async () => {
    window.localStorage.setItem(
      STORAGE,
      JSON.stringify([
        key("openai", "sk-ancienne-0001", { createdAt: 1 }),
        key("openai", "sk-recente-0002", { createdAt: 2, status: "active" }),
        key("groq", "gsk-en-pause-0003", { status: "paused" }),
        key("anthropic", "", { status: "revoked" }),
        key("inconnu", "sk-inconnue-0004"),
        key("mistral", "trop court"),
        null,
      ]),
    );
    await migrateLocalApiKeys();
    expect(mocks.saveApiKey.mock.calls).toEqual([
      [{ data: { provider: "OpenAI", apiKey: "sk-recente-0002" } }],
    ]);
    expect(window.localStorage.length).toBe(0);
  });

  it("ne remplace pas une clé déjà sur le serveur", async () => {
    mocks.listApiKeys.mockResolvedValue([{ provider: "OpenAI", last4: "9999" }]);
    window.localStorage.setItem(STORAGE, JSON.stringify([key("openai", "sk-locale-0001")]));
    await migrateLocalApiKeys();
    expect(mocks.saveApiKey).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(STORAGE)).toBeNull();
  });

  it("garde les clés si le serveur échoue, pour réessayer", async () => {
    const stored = JSON.stringify([key("openai", "sk-locale-0001")]);
    window.localStorage.setItem(STORAGE, stored);
    mocks.saveApiKey.mockRejectedValue(new Error("hors ligne"));
    await expect(migrateLocalApiKeys()).rejects.toThrow("hors ligne");
    expect(window.localStorage.getItem(STORAGE)).toBe(stored);
  });

  it("efface un stockage illisible ou sans clé utilisable, sans appeler le serveur", async () => {
    for (const raw of ["pas du json", "{}", "[]"]) {
      window.localStorage.setItem(STORAGE, raw);
      await migrateLocalApiKeys();
      expect(window.localStorage.getItem(STORAGE)).toBeNull();
    }
    await migrateLocalApiKeys();
    expect(mocks.listApiKeys).not.toHaveBeenCalled();
  });
});
