// src/server/directory/directory-sources.server.test.ts

import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  mapGleif,
  mapSirene,
  resetSecCache,
  searchSec,
  searchSources,
} from "./directory-sources.server";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const TICKERS = {
  "0": { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
  "1": { cik_str: 789019, ticker: "MSFT", title: "MICROSOFT CORP" },
  "2": { cik_str: 1, ticker: "APLE", title: "Apple Hospitality REIT, Inc." },
  "3": { cik_str: 2, ticker: "PINE", title: "Pineapple Holdings" },
};

const APPLE_DETAILS = {
  name: "Apple Inc.",
  sic: "3571",
  sicDescription: "Electronic Computers",
  website: "https://www.apple.com/",
  addresses: { business: { city: "CUPERTINO", stateOrCountry: "CA", zipCode: "95014" } },
};

describe("SIRENE", () => {
  test("une société est affichée et enregistrable", () => {
    const result = mapSirene({
      siren: "552100554",
      nom_complet: "TOTALENERGIES SE",
      tranche_effectif_salarie: "41",
      categorie_entreprise: "GE",
      etat_administratif: "A",
      nature_juridique: "5800",
      section_activite_principale: "B",
      siege: { activite_principale: "06.10Z", commune: "COURBEVOIE", code_postal: "92400" },
    });
    expect(result).toMatchObject({
      id: "552100554",
      industry: "Industries extractives",
      location: "COURBEVOIE (92400)",
      employees: 500,
      category: "Grande entreprise",
      storable: true,
    });
  });

  test("diffusion partielle : pas d'adresse et jamais enregistrée", () => {
    const result = mapSirene({
      siren: "123456789",
      nom_complet: "SOCIETE DISCRETE",
      statut_diffusion: "P",
      siege: { commune: "PARIS", code_postal: "75001" },
    });
    expect(result).toMatchObject({ city: "", postalCode: "", location: "—", storable: false });
  });

  test("un entrepreneur individuel (personne physique) n'est jamais enregistré", () => {
    expect(
      mapSirene({ siren: "987654321", nom_complet: "JEAN DUPONT", nature_juridique: "1000" })
        ?.storable,
    ).toBe(false);
    expect(
      mapSirene({
        siren: "987654322",
        nom_complet: "MARIE MARTIN",
        complements: { est_entrepreneur_individuel: true },
      })?.storable,
    ).toBe(false);
  });

  test("un SIREN invalide est ignoré", () => {
    expect(mapSirene({ siren: "12<script>", nom_complet: "X" })).toBeNull();
  });
});

describe("GLEIF", () => {
  test("un LEI valide est repris, un identifiant douteux est ignoré", () => {
    const entity = {
      legalName: { name: "ACME LLC" },
      legalAddress: { city: "Austin", country: "US" },
    };
    expect(mapGleif({ id: "5493001KJTIIGC8Y1R12", attributes: { entity } })).toMatchObject({
      id: "GLEIF:5493001KJTIIGC8Y1R12",
      countryCode: "US",
    });
    expect(mapGleif({ id: "../../x", attributes: { entity } })).toBeNull();
  });
});

describe("SEC EDGAR", () => {
  beforeEach(() => resetSecCache());

  test("trouve par nom et par ticker, avec les détails et un User-Agent", async () => {
    const fetcher = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith("company_tickers.json")) return jsonResponse(TICKERS);
      if (href.includes("CIK0000320193")) return jsonResponse(APPLE_DETAILS);
      return jsonResponse({}, 404);
    });

    const byName = await searchSec("apple", 10, fetcher as unknown as typeof fetch);
    expect(byName.map((c) => c.id)).toEqual(["SEC:320193", "SEC:1"]);
    expect(byName[0]).toMatchObject({
      name: "Apple Inc.",
      domain: "apple.com",
      industry: "Electronic Computers",
      location: "CUPERTINO, CA",
      countryCode: "US",
      source: "SEC",
    });

    const byTicker = await searchSec("msft", 10, fetcher as unknown as typeof fetch);
    expect(byTicker[0]?.id).toBe("SEC:789019");

    const headers = fetcher.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers["User-Agent"]).toBeTruthy();
    // La liste des tickers n'est téléchargée qu'une fois.
    expect(fetcher.mock.calls.filter(([u]) => String(u).endsWith("tickers.json"))).toHaveLength(1);
  });

  test("« Pineapple » ne sort pas pour « apple »", async () => {
    const fetcher = vi.fn(async () => jsonResponse(TICKERS));
    const result = await searchSec("apple", 10, fetcher as unknown as typeof fetch);
    expect(result.map((c) => c.name)).not.toContain("Pineapple Holdings");
  });
});

describe("toutes sources", () => {
  beforeEach(() => resetSecCache());

  test("France seule : pas d'appel à la SEC ; une source en panne n'empêche pas les autres", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes("recherche-entreprises")) {
        return jsonResponse({ results: [{ siren: "552100554", nom_complet: "TOTALENERGIES SE" }] });
      }
      return jsonResponse({}, 503);
    });
    const result = await searchSources("total", "FR", 10, fetcher as unknown as typeof fetch);
    expect(result.map((c) => c.id)).toEqual(["552100554"]);
    expect(fetcher.mock.calls.some(([u]) => String(u).includes("sec.gov"))).toBe(false);
    expect(
      fetcher.mock.calls.some(([u]) =>
        String(u).includes("filter%5Bentity.legalAddress.country%5D=FR"),
      ),
    ).toBe(true);
    error.mockRestore();
  });
});
