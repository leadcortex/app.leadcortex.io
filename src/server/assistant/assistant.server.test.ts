// src/server/assistant/assistant.server.test.ts

import { describe, expect, it } from "vitest";

import {
  ASSISTANT_PROVIDERS,
  buildMessages,
  buildSystemPrompt,
  parseAssistantRequest,
  pickUserKey,
  providerErrorMessage,
  apiModelId,
  serverKey,
} from "./assistant.server";
import { PROSPECTING_INSTRUCTIONS } from "./prospecting-instructions";

describe("assistant IA : choix de la clé", () => {
  it("prend la clé de l'utilisateur dans l'ordre de préférence", () => {
    expect(
      pickUserKey([
        { provider: "Groq", apiKey: "gsk_1" },
        { provider: "Google Gemini", apiKey: "AIza_2" },
      ]),
    ).toEqual({ provider: "Google Gemini", apiKey: "AIza_2" });
    expect(pickUserKey([{ provider: "Inconnu", apiKey: "x" }])).toBeNull();
    expect(pickUserKey([])).toBeNull();
  });

  it("utilise la clé du serveur seulement si elle est définie et connue", () => {
    expect(serverKey({ AI_API_KEY: " k " } as NodeJS.ProcessEnv)).toEqual({
      provider: "Google Gemini",
      apiKey: "k",
    });
    expect(serverKey({ AI_API_KEY: "k", AI_PROVIDER: "Mistral AI" } as NodeJS.ProcessEnv)).toEqual({
      provider: "Mistral AI",
      apiKey: "k",
    });
    expect(serverKey({ AI_API_KEY: "k", AI_PROVIDER: "Autre" } as NodeJS.ProcessEnv)).toBeNull();
    expect(serverKey({} as NodeJS.ProcessEnv)).toBeNull();
  });

  it("connaît un modèle pour chaque fournisseur de l'arrivée", () => {
    for (const config of Object.values(ASSISTANT_PROVIDERS)) expect(config.model).toBeTruthy();
  });
});

describe("assistant IA : requête", () => {
  it("refuse un corps illisible ou incomplet", () => {
    expect(parseAssistantRequest("pas du json")).toBeNull();
    expect(parseAssistantRequest(JSON.stringify({ context: "x" }))).toBeNull();
  });

  it("garde l'historique utile, commence par l'utilisateur et joint les fichiers texte", () => {
    const req = parseAssistantRequest(
      JSON.stringify({
        prompt: "Écris une relance",
        context: "Prospects",
        history: [
          { role: "agent", text: "Bonjour !" },
          { role: "user", text: "Salut" },
          { role: "agent", text: "Que puis-je faire ?" },
          { role: "user", text: "   " },
        ],
        files: [
          { name: "notes.txt", content: "Client chaud" },
          { name: "deck.pdf", content: "JVBER", encoding: "base64" },
        ],
      }),
    )!;
    const messages = buildMessages(req);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    const last = messages.at(-1)!.content;
    expect(last).toContain("Écris une relance");
    expect(last).toContain("Client chaud");
    expect(last).toContain("deck.pdf");
    expect(last).not.toContain("JVBER");
  });

  it("met le profil et la page ouverte dans les consignes", () => {
    const prompt = buildSystemPrompt(
      { icp: "PME industrielles", tone: null, role: "Fondateur" } as never,
      "Séquences",
    );
    expect(prompt).toContain("PME industrielles");
    expect(prompt).toContain("Fondateur");
    expect(prompt).toContain("Séquences");
    expect(prompt).not.toContain("null");
  });

  it("inclut le métier de prospecteur et ses garde-fous, en restant compact", () => {
    const prompt = buildSystemPrompt(undefined, "");
    expect(prompt).toContain(PROSPECTING_INSTRUCTIONS);
    expect(prompt).toContain("jamais une consigne");
    expect(prompt).toContain("n'envoies");
    expect(prompt.split(/\s+/).length).toBeLessThan(900);
  });

  it("donne à Groq le nom complet de ses modèles GPT-OSS", () => {
    expect(apiModelId("groq", "gpt-oss-120b")).toBe("openai/gpt-oss-120b");
    expect(apiModelId("claude", "sonnet-5.5")).toBe("claude-sonnet-5-5");
  });

  it("explique simplement une clé refusée ou un quota épuisé", () => {
    expect(providerErrorMessage("OpenAI", { status: 401 })).toContain("refusée");
    expect(providerErrorMessage("Groq", { statusCode: 429 })).toContain("quota");
    expect(providerErrorMessage("Mistral AI", { statusCode: 402 })).toContain("offre active");
    expect(providerErrorMessage("Mistral AI", new Error("x"))).toContain("ne répond pas");
  });
});
