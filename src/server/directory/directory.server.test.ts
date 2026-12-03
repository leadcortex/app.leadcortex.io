// src/server/directory/directory.server.test.ts

import { describe, expect, test } from "vitest";

import { searchDirectorySchema, directoryUseSchema } from "../../shared/domain/directory";
import { rowToResult, splitResultId } from "./directory.server";

describe("annuaire : identifiants", () => {
  test("reconnaît SIREN, SEC et GLEIF, refuse le reste", () => {
    expect(splitResultId("552100554")).toEqual({ source: "SIRENE", sourceId: "552100554" });
    expect(splitResultId("SEC:320193")).toEqual({ source: "SEC", sourceId: "320193" });
    expect(splitResultId("GLEIF:5493001KJTIIGC8Y1R12")).toEqual({
      source: "GLEIF",
      sourceId: "5493001KJTIIGC8Y1R12",
    });
    expect(splitResultId("SEC:1;drop")).toBeNull();
    expect(splitResultId("12345")).toBeNull();
  });

  test("une fiche enregistrée se relit comme un résultat de recherche", () => {
    const now = new Date();
    const result = rowToResult({
      id: "00000000-0000-0000-0000-000000000000",
      source: "SEC",
      sourceId: "320193",
      country: "US",
      name: "Apple Inc.",
      searchName: "apple inc",
      domain: "apple.com",
      domainOrigin: "source",
      industry: "Electronic Computers",
      industryCode: "3571",
      city: "CUPERTINO",
      postalCode: "95014",
      region: "CA",
      employees: 0,
      size: "",
      category: "Cotée (AAPL)",
      active: true,
      foundedOn: null,
      sourceUrl: "https://www.sec.gov/",
      hidden: false,
      useCount: 3,
      fetchedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    expect(result).toMatchObject({
      id: "SEC:320193",
      location: "CUPERTINO, CA",
      size: "—",
      source: "SEC",
    });
  });
});

describe("annuaire : validation des entrées", () => {
  test("requête bornée, pays connu, limite plafonnée", () => {
    expect(searchDirectorySchema.safeParse({ query: "apple" }).data).toEqual({
      query: "apple",
      country: "ALL",
      limit: 20,
    });
    expect(searchDirectorySchema.safeParse({ query: "" }).success).toBe(false);
    expect(searchDirectorySchema.safeParse({ query: "x".repeat(121) }).success).toBe(false);
    expect(searchDirectorySchema.safeParse({ query: "a", country: "DE" }).success).toBe(false);
    expect(searchDirectorySchema.safeParse({ query: "a", limit: 500 }).success).toBe(false);
  });

  test("un site proposé par un client doit être un simple domaine", () => {
    expect(directoryUseSchema.safeParse({ id: "SEC:1", domain: "acme.com" }).success).toBe(true);
    expect(
      directoryUseSchema.safeParse({ id: "SEC:1", domain: "javascript:alert(1)" }).success,
    ).toBe(false);
  });
});
