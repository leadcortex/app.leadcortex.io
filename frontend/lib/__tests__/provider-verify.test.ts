// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { verifyProviderKey, type Fetcher } from "@server/ai/provider-verify.server";

const OPENAI_KEY = "sk-proj-abcdefghijklmnopqrstuvwxyz123456";

function respond(status: number): Fetcher {
  return vi.fn(async () => new Response("{}", { status }));
}

describe("verifyProviderKey", () => {
  it("accepte une clé reconnue par le fournisseur", async () => {
    const fetcher = respond(200);
    await expect(verifyProviderKey("openai", OPENAI_KEY, fetcher)).resolves.toEqual({ ok: true });
    const [url, init] = vi.mocked(fetcher).mock.calls[0]!;
    expect(url).toBe("https://api.openai.com/v1/models");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${OPENAI_KEY}`);
    expect(init.redirect).toBe("error");
  });

  it("envoie les bons en-têtes à Anthropic et Google", async () => {
    const fetcher = respond(200);
    await verifyProviderKey("anthropic", "sk-ant-api03-abcdefghijklmnopqrstuvwxyz", fetcher);
    const [url, init] = vi.mocked(fetcher).mock.calls[0]!;
    expect(url).toContain("https://api.anthropic.com/v1/models");
    expect(init.headers).toMatchObject({ "anthropic-version": "2023-06-01" });

    const g = respond(200);
    await verifyProviderKey("google", "AIzaSyA-abcdefghijklmnopqrstuvwxyz12345", g);
    const [gUrl, gInit] = vi.mocked(g).mock.calls[0]!;
    expect(gUrl).not.toContain("AIza"); // la clé ne passe jamais dans l'URL
    expect(gInit.headers).toMatchObject({ "x-goog-api-key": expect.any(String) });
  });

  it("refuse une clé invalide, sans la répéter dans le message", async () => {
    const result = await verifyProviderKey("openai", OPENAI_KEY, respond(401));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("invalid");
      expect(result.message).not.toContain(OPENAI_KEY);
    }
  });

  it("signale un fournisseur injoignable", async () => {
    const down: Fetcher = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });
    await expect(verifyProviderKey("openai", OPENAI_KEY, down)).resolves.toMatchObject({
      ok: false,
      reason: "unreachable",
    });
    await expect(verifyProviderKey("openai", OPENAI_KEY, respond(503))).resolves.toMatchObject({
      ok: false,
      reason: "unreachable",
    });
  });

  it("accepte une clé valide dont le quota est atteint, avec un avertissement", async () => {
    const result = await verifyProviderKey("openai", OPENAI_KEY, respond(429));
    expect(result).toMatchObject({ ok: true, warning: expect.any(String) });
  });

  it("rejette sans appel réseau une clé au mauvais format", async () => {
    const fetcher = respond(200);
    const result = await verifyProviderKey("anthropic", OPENAI_KEY, fetcher);
    expect(result).toMatchObject({ ok: false, reason: "format" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
