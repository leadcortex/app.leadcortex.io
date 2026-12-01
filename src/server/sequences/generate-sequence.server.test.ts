// src/server/sequences/generate-sequence.server.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  isSameOriginRequest: vi.fn(),
  generateSequenceWithAi: vi.fn(),
  consumeAiQuota: vi.fn(),
}));

vi.mock("../security/ai-quota.server", () => ({ consumeAiQuota: mocks.consumeAiQuota }));

vi.mock("../auth/session.server", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("../http/web.server", () => ({ isSameOriginRequest: mocks.isSameOriginRequest }));
vi.mock("./sequence-ai.server", () => ({ generateSequenceWithAi: mocks.generateSequenceWithAi }));

import { GenerateSequenceInput, generateSequenceForRequest } from "./generate-sequence.server";

const request = new Request("https://app.example.test/_serverFn/x", { method: "POST" });
const data = { prompt: "Audit maintenance", audience: "CTO", tone: "direct", stepCount: 4 };

describe("generateSequenceForRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSameOriginRequest.mockReturnValue(true);
    mocks.getCurrentUser.mockResolvedValue({ id: "u1" });
    mocks.generateSequenceWithAi.mockResolvedValue({ ok: true });
    mocks.consumeAiQuota.mockResolvedValue(null);
  });

  it("refuse au-delà du quota sans appeler l'IA", async () => {
    mocks.consumeAiQuota.mockResolvedValue(42);
    await expect(generateSequenceForRequest(request, data)).rejects.toThrow(
      "Trop de générations. Réessayez dans 42 s.",
    );
    expect(mocks.consumeAiQuota).toHaveBeenCalledWith("u1");
    expect(mocks.generateSequenceWithAi).not.toHaveBeenCalled();
  });

  it("ne consomme pas de quota pour un visiteur non connecté", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(generateSequenceForRequest(request, data)).rejects.toThrow();
    expect(mocks.consumeAiQuota).not.toHaveBeenCalled();
  });

  it("refuse une origine étrangère sans appeler l'IA", async () => {
    mocks.isSameOriginRequest.mockReturnValue(false);
    await expect(generateSequenceForRequest(request, data)).rejects.toThrow();
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
    expect(mocks.generateSequenceWithAi).not.toHaveBeenCalled();
  });

  it("refuse un visiteur non connecté sans appeler l'IA", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(generateSequenceForRequest(request, data)).rejects.toThrow("Authentification requise.");
    expect(mocks.generateSequenceWithAi).not.toHaveBeenCalled();
  });

  it("génère pour un utilisateur connecté de même origine", async () => {
    await expect(generateSequenceForRequest(request, data)).resolves.toEqual({ ok: true });
    expect(mocks.getCurrentUser).toHaveBeenCalledWith(request);
    expect(mocks.generateSequenceWithAi).toHaveBeenCalledWith(data);
  });
});

describe("GenerateSequenceInput", () => {
  it("accepte les valeurs envoyées par le formulaire", () => {
    for (const tone of ["direct", "consultatif", "chaleureux", "technique"]) {
      expect(GenerateSequenceInput.safeParse({ ...data, tone }).success).toBe(true);
    }
    expect(
      GenerateSequenceInput.safeParse({ prompt: "a".repeat(2000), audience: "b".repeat(200), tone: "c".repeat(50) })
        .success,
    ).toBe(true);
  });

  it("refuse les champs trop longs", () => {
    expect(GenerateSequenceInput.safeParse({ ...data, prompt: "a".repeat(2001) }).success).toBe(false);
    expect(GenerateSequenceInput.safeParse({ ...data, audience: "a".repeat(201) }).success).toBe(false);
    expect(GenerateSequenceInput.safeParse({ ...data, tone: "a".repeat(51) }).success).toBe(false);
  });
});
