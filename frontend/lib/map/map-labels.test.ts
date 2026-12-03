import { describe, expect, it } from "vitest";

import { CONTINENT_MAX_ZOOM, FRENCH_NAME, LABEL_RULES, labelMinZoom } from "./map-labels";

describe("noms de lieux selon le zoom", () => {
  it("vue monde : aucun pays ni ville avant la fin des continents", () => {
    for (const rule of LABEL_RULES) expect(rule.minzoom).toBeGreaterThanOrEqual(CONTINENT_MAX_ZOOM);
  });

  it("grands pays, petits pays, grandes villes, puis le reste", () => {
    const order = [
      labelMinZoom("country", 1),
      labelMinZoom("country", 2),
      labelMinZoom("country", 3),
      labelMinZoom("city", 2),
      labelMinZoom("city", 5),
      labelMinZoom("city", 10),
      labelMinZoom("town"),
      labelMinZoom("village"),
      labelMinZoom("hamlet"),
    ] as number[];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(labelMinZoom("country", 6)).toBeGreaterThanOrEqual(6);
  });

  it("sans importance connue, un lieu est traité comme le moins important", () => {
    expect(labelMinZoom("country")).toBe(labelMinZoom("country", 6));
    expect(labelMinZoom("state")).toBeNull();
  });

  it("les micro-États attendent un zoom rapproché", () => {
    expect(labelMinZoom("country", 3, "Monaco")).toBeGreaterThan(
      labelMinZoom("country", 3, "Pays-Bas") as number,
    );
  });

  it("un seul nom : français d'abord, puis latin", () => {
    expect(FRENCH_NAME).toEqual([
      "coalesce",
      ["get", "name:fr"],
      ["get", "name:latin"],
      ["get", "name"],
    ]);
  });
});
