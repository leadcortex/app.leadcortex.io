// frontend/lib/__tests__/dashboard-layout.test.ts

import { describe, expect, it } from "vitest";
import { buildSections } from "@/lib/dashboard/layout";
import { DEFAULT_SECTIONS_PREFS, moveSection, toggleSection } from "@/lib/dashboard/sections";

const widgets = [
  { id: "a", section: "deals" as const },
  { id: "b", section: "prospects" as const },
];
const ids = (p = DEFAULT_SECTIONS_PREFS, extra = {}) =>
  buildSections(widgets, p, extra).map((s) => s.id);

describe("mise en page par section", () => {
  it("suit l'ordre choisi et ignore les sections sans contenu", () => {
    expect(ids()).toEqual(["prospects", "deals"]);
    let p = DEFAULT_SECTIONS_PREFS;
    for (let i = 0; i < 3; i++) p = moveSection(p, "deals", -1);
    expect(ids(p)).toEqual(["deals", "prospects"]);
  });

  it("retire les sections masquées", () => {
    expect(ids(toggleSection(DEFAULT_SECTIONS_PREFS, "deals"))).toEqual(["prospects"]);
    expect(ids({ ...DEFAULT_SECTIONS_PREFS, hidden: DEFAULT_SECTIONS_PREFS.order })).toEqual([]);
  });

  it("garde une section qui n'a que du contenu hors grille", () => {
    expect(ids(DEFAULT_SECTIONS_PREFS, { workflows: true })).toEqual([
      "prospects",
      "deals",
      "workflows",
    ]);
  });
});
