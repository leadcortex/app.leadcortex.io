import { describe, expect, it, vi } from "vitest";

import { geocode, looksFrench, mapNearPoint, searchNearby } from "./map-sources.server";

const base = {
  siren: "123456789",
  nom_complet: "ACME STUDIO",
  activite_principale: "62.01Z",
  section_activite_principale: "J",
  tranche_effectif_salarie: "12",
  categorie_entreprise: "PME",
  etat_administratif: "A",
  statut_diffusion: "O",
  siege: {
    siret: "12345678900011",
    adresse: "1 RUE DE LA REPUBLIQUE 69002 LYON",
    code_postal: "69002",
    libelle_commune: "LYON",
    latitude: "45.76",
    longitude: "4.83",
  },
};

describe("mapNearPoint", () => {
  it("garde une entreprise avec sa position", () => {
    const place = mapNearPoint(base)!;
    expect(place).toMatchObject({
      siren: "123456789",
      name: "ACME STUDIO",
      lat: 45.76,
      lon: 4.83,
      size: "20-49",
      category: "PME",
      section: "J",
    });
    expect(place.sourceUrl).toContain("123456789");
  });

  it("préfère l'établissement trouvé dans la zone au siège", () => {
    const place = mapNearPoint({
      ...base,
      matching_etablissements: [{ siret: "12345678900029", latitude: 43.6, longitude: 1.44 }],
    })!;
    expect(place.lat).toBe(43.6);
    expect(place.id).toBe("sirene:12345678900029");
  });

  it("écarte les personnes : entrepreneur individuel ou diffusion partielle", () => {
    expect(mapNearPoint({ ...base, nature_juridique: "1000" })).toBeNull();
    expect(mapNearPoint({ ...base, statut_diffusion: "P" })).toBeNull();
    expect(
      mapNearPoint({ ...base, complements: { est_entrepreneur_individuel: true } }),
    ).toBeNull();
  });

  it("écarte les entreprises fermées et sans position", () => {
    expect(mapNearPoint({ ...base, etat_administratif: "C" })).toBeNull();
    expect(mapNearPoint({ ...base, siege: { ...base.siege, latitude: null } })).toBeNull();
  });
});

describe("searchNearby", () => {
  it("interroge near_point avec la section et filtre les réponses", async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toContain("section_activite_principale=J");
      expect(String(url)).toContain("radius=5");
      return Response.json({ results: [base, { ...base, siren: "x" }] });
    });
    const places = await searchNearby(
      { lat: 45.7601, lon: 4.8301, radiusKm: 5, section: "J", naf: null, page: 1 },
      fetcher as unknown as typeof fetch,
    );
    expect(places).toHaveLength(1);
  });
});

describe("geocode", () => {
  it("France d'abord pour un lieu français, Photon ensuite si rien", async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      if (String(url).includes("geopf")) return Response.json({ features: [] });
      return Response.json({
        features: [{ geometry: { coordinates: [5.72, 45.19] }, properties: { name: "Grenoble" } }],
      });
    });
    const point = await geocode("Grenoble test-unique", fetcher as unknown as typeof fetch);
    expect(point).toMatchObject({ lat: 45.19, lon: 5.72 });
    expect(calls[0]).toContain("geopf");
    expect(calls[1]).toContain("photon");
  });

  it("reconnaît un lieu étranger", () => {
    expect(looksFrench("Austin, Texas")).toBe(false);
    expect(looksFrench("Lyon")).toBe(true);
    expect(looksFrench("75002 Paris")).toBe(true);
  });
});
