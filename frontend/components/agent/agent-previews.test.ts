import { describe, expect, it } from "vitest";

import { addPreview, resolveFocus, sectionsFor, type Preview } from "./agent-previews";

const p = (section: Preview["section"], at = 1): Preview => ({ section, at });

describe("sectionsFor", () => {
  it("ne crée que la section concernée", () => {
    expect(sectionsFor("create_prospects")).toEqual(["prospects"]);
    expect(sectionsFor("export_csv")).toEqual(["file"]);
    expect(sectionsFor("search", "trouve des agences à Lyon")).toEqual(["companies"]);
  });
  it("ajoute la carte si la demande en parle", () => {
    expect(sectionsFor("search", "Trouve des agences web à Lyon puis affiche la carte")).toEqual([
      "companies",
      "map",
    ]);
    expect(sectionsFor("open_map")).toEqual(["map"]);
  });
});

describe("addPreview", () => {
  it("met le plus récent en haut sans doublon", () => {
    const list = addPreview(addPreview([], p("file", 1)), p("map", 2));
    expect(addPreview(list, p("file", 3)).map((x) => x.section)).toEqual(["file", "map"]);
  });
});

describe("resolveFocus", () => {
  it("affiche directement l'unique aperçu", () => {
    expect(resolveFocus([p("file")], null)).toBe("file");
  });
  it("montre la liste quand il y en a plusieurs", () => {
    expect(resolveFocus([p("file"), p("map")], null)).toBeNull();
  });
  it("garde l'aperçu choisi s'il existe", () => {
    expect(resolveFocus([p("file"), p("map")], "map")).toBe("map");
    expect(resolveFocus([p("file")], "map")).toBe("file");
  });
});
