// frontend/lib/__tests__/auth-errors.test.ts

import { describe, expect, it } from "vitest";
import { authErrorMessage } from "@/lib/auth/auth-errors";

const GENERAL = "Une erreur est survenue. Réessayez.";

describe("authErrorMessage", () => {
  it("ne distingue pas un compte inconnu d'un mauvais mot de passe", () => {
    for (const code of ["INVALID_EMAIL_OR_PASSWORD", "USER_NOT_FOUND"]) {
      expect(authErrorMessage({ code, status: 401 })).toBe(
        "E-mail ou mot de passe incorrect. Si vous venez de vous inscrire, confirmez votre adresse avec l'e-mail reçu.",
      );
    }
  });

  it("demande d'attendre quand la limite d'essais est atteinte", () => {
    expect(authErrorMessage({ status: 429 })).toBe(
      "Trop de tentatives. Patientez un moment avant de réessayer.",
    );
  });

  it("signale un mot de passe divulgué", () => {
    expect(authErrorMessage({ code: "PASSWORD_COMPROMISED", status: 400 })).toBe(
      "Ce mot de passe figure dans une fuite connue.",
    );
  });

  it("explique les refus de connexion", () => {
    expect(authErrorMessage({ code: "EMAIL_NOT_VERIFIED", status: 403 })).toContain(
      "e-mail de confirmation",
    );
    expect(authErrorMessage({ code: "account_not_linked" })).toContain("avec votre mot de passe");
    expect(authErrorMessage({ code: "PROVIDER_NOT_FOUND", status: 404 })).toContain(
      "Google n'est pas encore configurée",
    );
  });

  it("ne reprend jamais le texte anglais du serveur", () => {
    const error = { code: "SOMETHING_NEW", status: 500, message: "Internal server error" };
    expect(authErrorMessage(error)).toBe(GENERAL);
    expect(authErrorMessage({})).toBe(GENERAL);
    expect(authErrorMessage({ code: "toString" })).toBe(GENERAL);
  });
});
