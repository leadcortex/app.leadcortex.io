// frontend/lib/__tests__/nav-layout.test.ts

import { describe, expect, it } from "vitest";
import {
  DEFAULT_NAV_LAYOUT,
  hasBubble,
  moveKey,
  normalizeLayout,
  addKey,
  buildBar,
  removeKey,
  type MobileNavLayout,
} from "@/lib/mobile/nav-layout";
import { isSectionActive } from "@/lib/mobile/nav-tree";

describe("normalizeLayout", () => {
  it("renvoie le défaut sans valeur", () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_NAV_LAYOUT);
    expect(normalizeLayout("n'importe quoi")).toEqual(DEFAULT_NAV_LAYOUT);
  });

  it("retire inconnus, doublons et modules en pause, force un booléen", () => {
    expect(
      normalizeLayout({
        keys: ["people", "x", "people", "emails", "home", "hub", "tasks", "sequences"],
        forceBubble: "yes",
      }),
    ).toEqual({ keys: ["people", "emails", "home", "sequences"], forceBubble: false });
  });

  it("complète à 4 avec les clés du défaut absentes, dans l'ordre du défaut", () => {
    expect(normalizeLayout({ keys: ["emails"] }).keys).toEqual([
      "emails",
      "people",
      "companies",
      "home",
    ]);
  });
});

describe("hasBubble", () => {
  it("bulle seulement avec 5 sections et Academy en 1re ou bulle forcée", () => {
    const keys = ["emails", "people", "companies", "home", "sequences"];
    expect(hasBubble(DEFAULT_NAV_LAYOUT)).toBe(false);
    expect(hasBubble({ keys, forceBubble: false })).toBe(false);
    expect(hasBubble({ keys, forceBubble: true })).toBe(true);
    expect(hasBubble({ keys: ["people", "home", "emails", "sequences"], forceBubble: true })).toBe(
      false,
    );
  });
});

describe("modifications", () => {
  const four: MobileNavLayout = {
    keys: ["people", "companies", "home", "carte"],
    forceBubble: false,
  };

  it("removeKey retire avec 5 sections mais pas sous 4", () => {
    expect(removeKey(DEFAULT_NAV_LAYOUT, "emails").keys).toEqual(four.keys);
    expect(removeKey(four, "people")).toBe(four);
  });

  it("addKey ajoute en fin, sans doublon, sans module en pause et sans dépasser 5", () => {
    expect(addKey(four, "emails").keys).toEqual([...four.keys, "emails"]);
    expect(addKey(four, "people")).toBe(four);
    expect(addKey(four, "hub")).toBe(four);
    expect(addKey(DEFAULT_NAV_LAYOUT, "emails")).toBe(DEFAULT_NAV_LAYOUT);
  });

  it("moveKey déplace une section", () => {
    expect(moveKey(DEFAULT_NAV_LAYOUT, 0, 4).keys).toEqual([
      "companies",
      "home",
      "carte",
      "emails",
      "people",
    ]);
  });
});

type Targets = { items: { to: string }[]; groups?: { items: { to: string }[] }[] };
const allTargets = (s: Targets) => [
  ...s.items.map((i) => i.to),
  ...(s.groups ?? []).flatMap((g) => g.items.map((i) => i.to)),
];

describe("buildBar", () => {
  it("par défaut : 5 pages dont la Carte Lead, Séquences rangées dans « Autre »", () => {
    const { bubble, main } = buildBar(DEFAULT_NAV_LAYOUT);
    expect(bubble).toBeNull();
    expect(main.map((s) => s.key)).toEqual([
      "people",
      "companies",
      "home",
      "carte",
      "emails",
      "other",
    ]);
    expect(allTargets(main[main.length - 1]!)).toEqual(["/app/sequences"]);
  });

  it("pages retirées dans « Autre », sans module en pause", () => {
    const { bubble, main } = buildBar({
      keys: ["emails", "people", "sequences", "companies"],
      forceBubble: false,
    });
    expect(bubble).toBeNull();
    const other = main[main.length - 1]!;
    expect(other.key).toBe("other");
    expect(allTargets(other)).toEqual(["/app/carte", "/app"]);
    expect(isSectionActive(other, "/app")).toBe(true);
    expect(isSectionActive(other, "/app/people")).toBe(false);
    const home = buildBar(DEFAULT_NAV_LAYOUT).main.find((x) => x.key === "home")!;
    expect(isSectionActive(home, "/app")).toBe(true);
    expect(isSectionActive(home, "/app/people")).toBe(false);
  });
});
