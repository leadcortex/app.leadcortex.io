import { describe, expect, it } from "vitest";

import { distanceKm, extractPlaces, guessNafSection, nearbySchema } from "./map";

describe("extractPlaces", () => {
  it("lit les villes après « à », séparées par « et » ou des virgules", () => {
    expect(extractPlaces("agences web à Lyon et Grenoble")).toEqual(["Lyon", "Grenoble"]);
    expect(extractPlaces("boulangeries à Paris, à Lille et à Nantes")).toEqual([
      "Paris",
      "Lille",
      "Nantes",
    ]);
  });

  it("garde les articles des noms de villes", () => {
    expect(extractPlaces("garages autour du Mans")).toEqual([]);
    expect(extractPlaces("plombiers à Le Mans")).toEqual(["Le Mans"]);
    expect(extractPlaces("cabinets près de La Rochelle")).toEqual(["La Rochelle"]);
  });

  it("ne coupe pas un nom qui commence comme un mot-clé", () => {
    expect(extractPlaces("startups vers Versailles")).toEqual(["Versailles"]);
    expect(extractPlaces("hôtels à Angers")).toEqual(["Angers"]);
  });

  it("lit une ville sans préposition", () => {
    expect(extractPlaces("restauration Lyon")).toEqual(["Lyon"]);
    expect(extractPlaces("boulangeries Paris 11")).toEqual(["Paris 11"]);
    expect(extractPlaces("agences web Lyon Villeurbanne")).toEqual(["Lyon", "Villeurbanne"]);
    expect(extractPlaces("plombiers Le Mans")).toEqual(["Le Mans"]);
    expect(extractPlaces("Agences web")).toEqual([]);
    expect(extractPlaces("Restauration")).toEqual([]);
  });

  it("rend une liste vide sans lieu", () => {
    expect(extractPlaces("agences web")).toEqual([]);
  });
});

describe("guessNafSection", () => {
  it("devine le secteur depuis un texte libre", () => {
    expect(guessNafSection("Éditeurs de logiciels SaaS")).toBe("J");
    expect(guessNafSection("restaurants et traiteurs")).toBe("I");
    expect(guessNafSection("entreprises du BTP")).toBe("F");
    expect(guessNafSection("")).toBeNull();
    expect(guessNafSection("quelque chose")).toBeNull();
  });
});

describe("nearbySchema", () => {
  it("borne le rayon et refuse un code NAF mal formé", () => {
    expect(nearbySchema.safeParse({ lat: 45, lon: 4, radiusKm: 80 }).success).toBe(false);
    expect(nearbySchema.safeParse({ lat: 45, lon: 4, radiusKm: 5, naf: "6201" }).success).toBe(
      false,
    );
    expect(nearbySchema.parse({ lat: 45, lon: 4, radiusKm: 5 })).toMatchObject({
      section: null,
      naf: null,
      page: 1,
    });
  });
});

describe("distanceKm", () => {
  it("Paris → Lyon ≈ 392 km", () => {
    const km = distanceKm({ lat: 48.8566, lon: 2.3522 }, { lat: 45.764, lon: 4.8357 });
    expect(km).toBeGreaterThan(385);
    expect(km).toBeLessThan(400);
  });
});
