// src/server/account/preferences.server.test.ts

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
  MAX_PREFERENCES_BYTES,
  parsePreferencesPatch,
  updatePreferencesForRequest,
} from "./preferences.server";

const request = new Request("https://app.example.test/_serverFn/x", { method: "POST" });

beforeEach(() => vi.clearAllMocks());

describe("validation des préférences", () => {
  test("accepte les blocs connus", () => {
    const patch = {
      targeting: { sectors: ["SaaS"], companySizes: ["11-50"] },
      messaging: { language: "fr", timezone: "Europe/Paris" },
      assistant: { source: "app", research: "gemini", work: "claude", single: false },
      consents: { productEmails: true },
    };
    expect(parsePreferencesPatch(patch)).toEqual(patch);
  });

  test.each([
    ["clé inconnue à la racine", { theme: "dark" }],
    ["clé inconnue dans un bloc", { messaging: { color: "red" } }],
    ["consentement inconnu", { consents: { sellMyData: true } }],
    ["valeur hors liste", { targeting: { companySizes: ["énorme"] } }],
    ["fuseau invalide", { messaging: { timezone: "'; drop table users;--" } }],
    ["identifiant de modèle invalide", { assistant: { work: "claude<script>" } }],
    ["pas un objet", "texte"],
    [
      "tableau trop long",
      { targeting: { sectors: Array.from({ length: 31 }, (_, i) => `s${i}`) } },
    ],
  ])("refuse : %s", (_, data) => {
    expect(() => parsePreferencesPatch(data)).toThrow("Préférences invalides.");
  });

  test("refuse ce qui dépasse la taille maximale", () => {
    const data = { messaging: { signature: "x".repeat(MAX_PREFERENCES_BYTES) } };
    expect(() => parsePreferencesPatch(data)).toThrow("Préférences trop volumineuses.");
  });
});

describe("enregistrement protégé", () => {
  test("sans session : refusé, aucune requête", async () => {
    mocks.isSameOriginRequest.mockReturnValue(true);
    mocks.getCurrentUser.mockResolvedValue(null);
    await expect(updatePreferencesForRequest(request, {})).rejects.toThrow(
      "Authentification requise.",
    );
    expect(mocks.withUser).not.toHaveBeenCalled();
  });

  test("origine étrangère : refusé avant toute lecture de session", async () => {
    mocks.isSameOriginRequest.mockReturnValue(false);
    await expect(updatePreferencesForRequest(request, {})).rejects.toThrow(
      "Origine de requête invalide.",
    );
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
  });
});
