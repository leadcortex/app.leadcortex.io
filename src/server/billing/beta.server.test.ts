// src/server/billing/beta.server.test.ts

import { describe, expect, it } from "vitest";

import { betaAiDailyLimit, betaInfo, isBetaActive } from "./beta.server";

const NOW = Date.parse("2027-02-15T12:00:00Z");
const env = (vars: Record<string, string>) => vars as NodeJS.ProcessEnv;

describe("bêta gratuite", () => {
  it("active seulement avec BETA_MODE=true", () => {
    expect(isBetaActive(env({}), NOW)).toBe(false);
    expect(isBetaActive(env({ BETA_MODE: "false" }), NOW)).toBe(false);
    expect(isBetaActive(env({ BETA_MODE: "1" }), NOW)).toBe(false);
    expect(isBetaActive(env({ BETA_MODE: "true" }), NOW)).toBe(true);
    expect(isBetaActive(env({ BETA_MODE: " TRUE " }), NOW)).toBe(true);
  });

  it("s'arrête à BETA_END_DATE ; une date illisible ferme la bêta", () => {
    const on = { BETA_MODE: "true" };
    expect(isBetaActive(env({ ...on, BETA_END_DATE: "2027-03-01" }), NOW)).toBe(true);
    expect(isBetaActive(env({ ...on, BETA_END_DATE: "2027-02-01" }), NOW)).toBe(false);
    expect(isBetaActive(env({ ...on, BETA_END_DATE: "bientôt" }), NOW)).toBe(false);
  });

  it("plafond IA : 30 par défaut, valeur entière de 1 à 1000 sinon", () => {
    expect(betaAiDailyLimit(env({}))).toBe(30);
    expect(betaAiDailyLimit(env({ BETA_AI_DAILY_LIMIT: "50" }))).toBe(50);
    for (const bad of ["0", "-3", "2.5", "abc", "5000"]) {
      expect(betaAiDailyLimit(env({ BETA_AI_DAILY_LIMIT: bad }))).toBe(30);
    }
  });

  it("informations exposées à l'interface : la date de fin seulement", () => {
    expect(betaInfo(env({}))).toBeNull();
    expect(betaInfo(env({ BETA_MODE: "true" }))).toEqual({ endsAt: null });
    expect(betaInfo(env({ BETA_MODE: "true", BETA_END_DATE: "2099-01-01T00:00:00Z" }))).toEqual({
      endsAt: "2099-01-01T00:00:00.000Z",
    });
  });
});
