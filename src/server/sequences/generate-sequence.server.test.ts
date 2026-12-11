// src/server/sequences/generate-sequence.server.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  isSameOriginRequest: vi.fn(),
  generateSequenceWithAi: vi.fn(),
  consumeAiQuota: vi.fn(),
  loadUserData: vi.fn(),
  withUser: vi.fn(),
}));

vi.mock("../security/ai-quota.server", () => ({ consumeAiQuota: mocks.consumeAiQuota }));
vi.mock("../assistant/assistant.server", () => ({ loadUserData: mocks.loadUserData }));
vi.mock("../db/with-user.server", () => ({ withUser: mocks.withUser }));

vi.mock("../auth/session.server", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("../http/web.server", () => ({ isSameOriginRequest: mocks.isSameOriginRequest }));
vi.mock("./sequence-ai.server", () => ({ generateSequenceWithAi: mocks.generateSequenceWithAi }));

import { GenerateSequenceInput, generateSequenceForRequest } from "./generate-sequence.server";

const request = new Request("https://app.example.test/_serverFn/x", { method: "POST" });
const data = { prompt: "Audit maintenance", audience: "CTO", tone: "direct", stepCount: 4 };
const prospectId = "8f0c2b1e-4a7d-4c3b-9e21-5d6f7a8b9c0d";

describe("generateSequenceForRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSameOriginRequest.mockReturnValue(true);
    mocks.getCurrentUser.mockResolvedValue({ id: "u1" });
    mocks.generateSequenceWithAi.mockResolvedValue({ ok: true });
    mocks.consumeAiQuota.mockResolvedValue(null);
    mocks.loadUserData.mockResolvedValue({
      keys: [],
      profile: {
        valueProposition: "Audit",
        icp: "PME",
        tone: "direct",
        preferences: { messaging: { signature: "Paul" } },
      },
    });
    mocks.withUser.mockResolvedValue([]);
  });

  it("transmet le profil expéditeur, sans le texte de la signature", async () => {
    await generateSequenceForRequest(request, data);
    expect(mocks.generateSequenceWithAi).toHaveBeenCalledWith(data, {
      keys: [],
      sender: expect.objectContaining({ offer: "Audit", target: "PME", hasSignature: true }),
      prospect: undefined,
    });
    expect(mocks.withUser).not.toHaveBeenCalled();
  });

  it("charge le prospect demandé, sans son nom", async () => {
    mocks.withUser.mockResolvedValue([
      {
        title: "DAF",
        company: "Acme",
        industry: "",
        location: "",
        signal: "Levée",
        enrichment: { companySize: "51-200", sector: "Commerce (NAF 47.11F)" },
      },
    ]);
    await generateSequenceForRequest(request, { ...data, prospectId });
    expect(mocks.withUser).toHaveBeenCalledWith("u1", expect.any(Function));
    expect(mocks.generateSequenceWithAi.mock.calls[0]![1].prospect).toEqual({
      title: "DAF",
      company: "Acme",
      industry: "Commerce (NAF 47.11F)",
      location: "",
      signal: "Levée",
      companySize: "51-200",
      technologies: undefined,
    });
  });

  it("refuse un prospect introuvable (ou d'un autre utilisateur)", async () => {
    await expect(generateSequenceForRequest(request, { ...data, prospectId })).rejects.toThrow(
      "Prospect introuvable.",
    );
    expect(mocks.generateSequenceWithAi).not.toHaveBeenCalled();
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
    await expect(generateSequenceForRequest(request, data)).rejects.toThrow(
      "Authentification requise.",
    );
    expect(mocks.generateSequenceWithAi).not.toHaveBeenCalled();
  });

  it("génère pour un utilisateur connecté de même origine", async () => {
    await expect(generateSequenceForRequest(request, data)).resolves.toEqual({ ok: true });
    expect(mocks.getCurrentUser).toHaveBeenCalledWith(request);
    expect(mocks.generateSequenceWithAi).toHaveBeenCalledWith(
      data,
      expect.objectContaining({ keys: [] }),
    );
  });
});

describe("GenerateSequenceInput", () => {
  it("accepte les valeurs envoyées par le formulaire", () => {
    for (const tone of ["direct", "consultatif", "chaleureux", "technique"]) {
      expect(GenerateSequenceInput.safeParse({ ...data, tone }).success).toBe(true);
    }
    expect(
      GenerateSequenceInput.safeParse({
        prompt: "a".repeat(2000),
        audience: "b".repeat(200),
        tone: "c".repeat(50),
      }).success,
    ).toBe(true);
  });

  it("refuse un identifiant de prospect qui n'est pas un UUID", () => {
    expect(GenerateSequenceInput.safeParse({ ...data, prospectId: "1 OR 1=1" }).success).toBe(
      false,
    );
  });

  it("refuse les champs trop longs", () => {
    expect(GenerateSequenceInput.safeParse({ ...data, prompt: "a".repeat(2001) }).success).toBe(
      false,
    );
    expect(GenerateSequenceInput.safeParse({ ...data, audience: "a".repeat(201) }).success).toBe(
      false,
    );
    expect(GenerateSequenceInput.safeParse({ ...data, tone: "a".repeat(51) }).success).toBe(false);
  });
});
