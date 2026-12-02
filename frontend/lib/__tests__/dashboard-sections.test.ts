// frontend/lib/__tests__/dashboard-sections.test.ts

import { describe, expect, it } from "vitest";
import { getGreeting } from "@/lib/dashboard/greeting";
import {
  DEFAULT_SECTIONS_PREFS,
  moveSection,
  sanitizeSectionsPrefs,
  showAllSections,
  toggleSection,
} from "@/lib/dashboard/sections";

const at = (h: number, m = 0) => new Date(2026, 10, 26, h, m);

describe("accueil du Dashboard", () => {
  it("choisit l'accueil selon l'heure", () => {
    expect(getGreeting(at(4, 59))).toBe("Bonsoir");
    expect(getGreeting(at(5))).toBe("Bonjour");
    expect(getGreeting(at(11, 59))).toBe("Bonjour");
    expect(getGreeting(at(12))).toBe("Bon après-midi");
    expect(getGreeting(at(18))).toBe("Bonsoir");
  });
});

describe("préférences des sections", () => {
  it("revient au défaut si la préférence est illisible", () => {
    for (const raw of [null, 42, "x", { order: "non" }, { order: ["trend"], hidden: ["kpi"] }])
      expect(sanitizeSectionsPrefs(raw)).toEqual(DEFAULT_SECTIONS_PREFS);
  });

  it("ajoute à la fin les sections absentes et retire les doublons", () => {
    expect(sanitizeSectionsPrefs({ order: ["agenda", "agenda"], hidden: [] }).order).toEqual([
      "agenda",
      "prospects",
      "companies",
      "engagement",
      "deals",
      "workflows",
    ]);
  });

  it("masque et déplace une section sans sortir des bornes", () => {
    const p = DEFAULT_SECTIONS_PREFS;
    expect(toggleSection(p, "deals").hidden).toEqual(["deals"]);
    expect(toggleSection(toggleSection(p, "deals"), "deals").hidden).toEqual([]);
    expect(moveSection(p, "companies", -1).order[0]).toBe("companies");
    expect(moveSection(p, "prospects", -1)).toEqual(p);
    expect(moveSection(p, "agenda", 1)).toEqual(p);
  });

  it("réaffiche tout sans perdre l'ordre choisi", () => {
    const moved = moveSection(DEFAULT_SECTIONS_PREFS, "engagement", -1);
    const p = toggleSection(toggleSection(moved, "deals"), "agenda");
    expect(showAllSections(p)).toEqual({ order: moved.order, hidden: [] });
  });
});
