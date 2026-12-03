// src/server/onboarding/onboarding.server.test.ts

import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  isSameOriginRequest: vi.fn(),
  withUser: vi.fn(),
}));

vi.mock("../auth/session.server", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("../http/web.server", () => ({ isSameOriginRequest: mocks.isSameOriginRequest }));
vi.mock("../db/with-user.server", () => ({ withUser: mocks.withUser }));

import {
  ONBOARDING_PROVIDERS,
  deleteApiKeyForRequest,
  getOnboardingForRequest,
  listApiKeysForRequest,
  parseDeleteApiKey,
  parseSaveOnboarding,
  saveOnboardingForRequest,
} from "./onboarding.server";

const request = new Request("https://app.example.test/_serverFn/x", { method: "POST" });
const secretKey = "sk-ant-api03-NE-DOIT-JAMAIS-SORTIR-9876";

function failure(work: () => unknown): Error {
  try {
    work();
  } catch (error) {
    return error as Error;
  }
  throw new Error("L'appel aurait dû échouer.");
}

function exposes(error: Error, text: string): boolean {
  const seen = [
    error.message,
    String(error.stack),
    JSON.stringify(error),
    String(error.cause ?? ""),
  ];
  return seen.some((part) => part.includes(text));
}

describe("validation des entrées", () => {
  test("accepte un questionnaire complet et les fournisseurs du questionnaire", () => {
    const parsed = parseSaveOnboarding({
      answers: {
        role: "a".repeat(120),
        icp: "b".repeat(2000),
        channel: "LinkedIn",
        sector: null,
        goal: "10-50",
        tone: "Direct",
        value: "c".repeat(2000),
        objections: "d".repeat(2000),
      },
      apiKeys: { Anthropic: secretKey, "Google Gemini": "AIza12345678" },
      outcome: "completed",
    });
    expect(parsed.apiKeys?.Anthropic).toBe(secretKey);
    expect(parsed.outcome).toBe("completed");
    expect(ONBOARDING_PROVIDERS).toEqual([
      "Anthropic",
      "OpenAI",
      "Google Gemini",
      "Groq",
      "Mistral AI",
      "Perplexity",
      "DeepSeek",
    ]);
  });

  test("accepte « passer » sans réponse ni clé", () => {
    expect(parseSaveOnboarding({ answers: {}, outcome: "skipped" })).toEqual({
      answers: {},
      outcome: "skipped",
    });
  });

  test.each([
    [
      "champ inconnu dans les réponses",
      { answers: { role: "x", admin: true }, outcome: "completed" },
    ],
    ["champ inconnu à la racine", { answers: {}, outcome: "completed", userId: "x" }],
    ["fournisseur inconnu", { answers: {}, apiKeys: { Inconnu: secretKey }, outcome: "completed" }],
    ["réponse courte trop longue", { answers: { role: "a".repeat(121) }, outcome: "completed" }],
    ["réponse longue trop longue", { answers: { icp: "a".repeat(2001) }, outcome: "completed" }],
    [
      "clé trop longue",
      { answers: {}, apiKeys: { OpenAI: `${secretKey}${"x".repeat(512)}` }, outcome: "completed" },
    ],
    ["clé trop courte", { answers: {}, apiKeys: { OpenAI: "sk-1234" }, outcome: "completed" }],
    [
      "clé avec espace",
      { answers: {}, apiKeys: { OpenAI: "sk-ant api03-NE-DOIT-JAMAIS" }, outcome: "completed" },
    ],
    ["issue inconnue", { answers: {}, outcome: "done" }],
  ])("refuse : %s, sans répéter la clé", (_label, input) => {
    const error = failure(() => parseSaveOnboarding(input));
    expect(error.message).toMatch(/invalides/);
    expect(exposes(error, "NE-DOIT-JAMAIS")).toBe(false);
    expect(exposes(error, "api03")).toBe(false);
  });

  test("refuse une clé qui accompagne un fournisseur inconnu sans la répéter", () => {
    const error = failure(() =>
      parseSaveOnboarding({
        answers: {},
        apiKeys: { OpenAI: secretKey, Pirate: secretKey },
        outcome: "completed",
      }),
    );
    expect(exposes(error, secretKey)).toBe(false);
  });

  test("suppression : seulement un fournisseur connu", () => {
    expect(parseDeleteApiKey({ provider: "Groq" })).toEqual({ provider: "Groq" });
    expect(() => parseDeleteApiKey({ provider: "Inconnu" })).toThrow(/invalides/);
    expect(() => parseDeleteApiKey({ provider: "Groq", userId: "x" })).toThrow(/invalides/);
  });
});

describe("contrôle d'accès", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSameOriginRequest.mockReturnValue(true);
    mocks.getCurrentUser.mockResolvedValue({ id: "11111111-1111-4111-8111-111111111111" });
    mocks.withUser.mockResolvedValue({ profile: null, done: false, keys: [] });
  });

  test("écritures refusées depuis une origine étrangère, avant toute lecture de session", async () => {
    mocks.isSameOriginRequest.mockReturnValue(false);
    await expect(
      saveOnboardingForRequest(request, { answers: {}, outcome: "skipped" }),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(deleteApiKeyForRequest(request, { provider: "Groq" })).rejects.toThrow(
      "Origine de requête invalide.",
    );
    await expect(listApiKeysForRequest(request)).rejects.toThrow("Origine de requête invalide.");
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
    expect(mocks.withUser).not.toHaveBeenCalled();
  });

  test("sans session, tout est refusé sans toucher la base", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(getOnboardingForRequest(request)).rejects.toThrow("Authentification requise.");
    await expect(listApiKeysForRequest(request)).rejects.toThrow("Authentification requise.");
    await expect(
      saveOnboardingForRequest(request, { answers: {}, outcome: "skipped" }),
    ).rejects.toThrow("Authentification requise.");
    await expect(deleteApiKeyForRequest(request, { provider: "Groq" })).rejects.toThrow(
      "Authentification requise.",
    );
    expect(mocks.withUser).not.toHaveBeenCalled();
  });

  test("la lecture passe par withUser avec l'utilisateur de la session", async () => {
    await expect(getOnboardingForRequest(request)).resolves.toEqual({
      profile: null,
      done: false,
      keys: [],
    });
    expect(mocks.withUser).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      expect.any(Function),
    );
  });

  test("la liste des clés ne lit que le fournisseur et les 4 derniers caractères", async () => {
    const rows = [{ provider: "Groq", last4: "9876" }];
    const select = vi.fn((_columns: Record<string, unknown>) => ({
      from: () => ({ where: () => ({ orderBy: async () => rows }) }),
    }));
    mocks.withUser.mockImplementation(async (_id, work) => work({ select }));
    await expect(listApiKeysForRequest(request)).resolves.toEqual(rows);
    expect(Object.keys(select.mock.calls[0]![0])).toEqual(["provider", "last4"]);
  });

  test("une panne de base donne un message neutre, sans la requête ni la clé", async () => {
    vi.stubEnv("API_KEY_ENCRYPTION_KEY", "ab".repeat(32));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.withUser.mockRejectedValue(
      new Error(`Failed query: insert into "user_api_keys" params: ${secretKey}`),
    );
    const error = await saveOnboardingForRequest(request, {
      answers: {},
      apiKeys: { Anthropic: secretKey },
      outcome: "completed",
    }).catch((caught: Error) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("L'enregistrement a échoué.");
    expect(exposes(error as Error, secretKey)).toBe(false);
    expect(JSON.stringify(logged.mock.calls.map((call) => call.map(String)))).not.toContain(
      secretKey,
    );
    logged.mockRestore();
    vi.unstubAllEnvs();
  });
});
