// src/shared/domain/company.test.ts

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import {
  companyIdSchema,
  companyInputSchema,
  companyPatchSchema,
  listCompaniesSchema,
} from "./company";

const accepts = (data: object) => companyInputSchema.safeParse({ name: "A", ...data }).success;

describe("schémas Entreprise", () => {
  test("accepte une entreprise avec seulement un nom", () => {
    expect(companyInputSchema.parse({ name: " Acme " })).toEqual({
      name: "Acme",
      domain: "",
      industry: "",
      location: "",
      size: "",
      revenue: "",
      employees: 0,
      intent: "warm",
    });
  });

  test("refuse un nom vide, un effectif ou une intention invalides", () => {
    expect(companyInputSchema.safeParse({ name: "  " }).success).toBe(false);
    for (const employees of [-1, 1.5, 10_000_001]) {
      expect(accepts({ employees })).toBe(false);
    }
    expect(accepts({ intent: "brûlant" })).toBe(false);
  });

  test("refuse id, userId et les champs inconnus", () => {
    for (const extra of [{ id: crypto.randomUUID() }, { userId: "x" }, { inconnu: 1 }]) {
      expect(accepts(extra)).toBe(false);
      expect(companyPatchSchema.safeParse(extra).success).toBe(false);
    }
  });

  test("un patch ne remet pas les valeurs par défaut et accepte null pour effacer", () => {
    expect(companyPatchSchema.parse({ name: "B" })).toEqual({ name: "B" });
    expect(companyPatchSchema.parse({ website: null })).toEqual({ website: null });
  });

  test("liens : logo en https, site et LinkedIn en http(s)", () => {
    expect(accepts({ companyLogoUrl: "http://exemple.fr/a.png" })).toBe(false);
    expect(accepts({ companyLogoUrl: "https://exemple.fr/a.png" })).toBe(true);
    expect(accepts({ website: "javascript:alert(1)" })).toBe(false);
    expect(accepts({ linkedin: "data:text/html,x" })).toBe(false);
    expect(accepts({ website: "http://exemple.fr" })).toBe(true);
  });

  test("borne les longueurs et les étiquettes", () => {
    expect(accepts({ name: "a".repeat(201) })).toBe(false);
    expect(accepts({ description: "a".repeat(5001) })).toBe(false);
    expect(accepts({ notes: "a".repeat(5001) })).toBe(false);
    expect(accepts({ tags: Array.from({ length: 51 }, (_, i) => `t${i}`) })).toBe(false);
  });

  test("pagination bornée à 100 et identifiant uuid", () => {
    expect(listCompaniesSchema.parse(undefined)).toEqual({ limit: 50, offset: 0 });
    expect(listCompaniesSchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(listCompaniesSchema.safeParse({ offset: -1 }).success).toBe(false);
    expect(listCompaniesSchema.safeParse({ userId: "x" }).success).toBe(false);
    expect(companyIdSchema.safeParse({ id: "c1" }).success).toBe(false);
  });

  test("le module partagé n'importe rien du serveur", () => {
    const source = readFileSync(new URL("./company.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/from\s+["'][^"']*(server|drizzle|node:)/);
  });
});
