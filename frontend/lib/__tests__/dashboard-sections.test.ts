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

  it("ajoute à la fin les sections absentes, retire doublons et modules en pause", () => {
    expect(
      sanitizeSectionsPrefs({ order: ["engagement", "engagement", "agenda"], hidden: ["deals"] }),
    ).toEqual({ order: ["engagement", "prospects", "companies"], hidden: [] });
  });

  it("masque et déplace une section sans sortir des bornes", () => {
    const p = DEFAULT_SECTIONS_PREFS;
    expect(toggleSection(p, "engagement").hidden).toEqual(["engagement"]);
    expect(toggleSection(toggleSection(p, "engagement"), "engagement").hidden).toEqual([]);
    expect(moveSection(p, "companies", -1).order[0]).toBe("companies");
    expect(moveSection(p, "prospects", -1)).toEqual(p);
    expect(moveSection(p, "engagement", 1)).toEqual(p);
  });

  it("réaffiche tout sans perdre l'ordre choisi", () => {
    const moved = moveSection(DEFAULT_SECTIONS_PREFS, "engagement", -1);
    const p = toggleSection(toggleSection(moved, "prospects"), "engagement");
    expect(showAllSections(p)).toEqual({ order: moved.order, hidden: [] });
  });
});
