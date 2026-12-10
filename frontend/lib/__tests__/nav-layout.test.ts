// frontend/lib/__tests__/nav-layout.test.ts

import { describe, expect, it } from "vitest";
import {
  DEFAULT_NAV_LAYOUT,
  hasBubble,
  moveKey,
  normalizeLayout,
  addKey,
  applyDrop,
  buildBar,
  removeKey,
  type MobileNavLayout,
} from "@/lib/mobile/nav-layout";
import { isSectionActive } from "@/lib/mobile/nav-tree";

const base = { header: "carte", accountSide: "left" as const };

describe("normalizeLayout", () => {
  it("renvoie le défaut sans valeur", () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_NAV_LAYOUT);
    expect(normalizeLayout("n'importe quoi")).toEqual(DEFAULT_NAV_LAYOUT);
  });

  it("retire inconnus, doublons, page de l'en-tête et modules en pause", () => {
    expect(
      normalizeLayout({
        ...base,
        keys: ["people", "x", "people", "carte", "emails", "home", "hub", "tasks", "enrichment"],
        accountSide: "ailleurs",
        forceBubble: "yes",
      }),
    ).toEqual({ ...base, keys: ["people", "emails", "home", "enrichment"], forceBubble: false });
  });

  it("complète à 4 avec les clés du défaut absentes, dans l'ordre du défaut", () => {
    expect(normalizeLayout({ ...base, keys: ["emails"] }).keys).toEqual([
      "emails",
      "home",
      "people",
      "agent",
    ]);
  });

  it("remplace un réglage de l'ancienne disposition (sans en-tête) par le défaut", () => {
    expect(normalizeLayout({ keys: ["people", "companies", "home", "enrichment"] })).toEqual(
      DEFAULT_NAV_LAYOUT,
    );
  });
});

describe("hasBubble", () => {
  it("bulle seulement avec 5 sections et Academy en 1re ou bulle forcée", () => {
    const keys = ["emails", "people", "companies", "home", "enrichment"];
    expect(hasBubble(DEFAULT_NAV_LAYOUT)).toBe(false);
    expect(hasBubble({ ...base, keys, forceBubble: false })).toBe(false);
    expect(hasBubble({ ...base, keys, forceBubble: true })).toBe(true);
    const four = ["people", "home", "emails", "enrichment"];
    expect(hasBubble({ ...base, keys: four, forceBubble: true })).toBe(false);
  });
});

describe("modifications", () => {
  const four: MobileNavLayout = {
    ...DEFAULT_NAV_LAYOUT,
    keys: ["home", "people", "agent", "companies"],
  };

  it("removeKey retire avec 5 sections mais pas sous 4", () => {
    expect(removeKey(DEFAULT_NAV_LAYOUT, "carte").keys).toEqual(four.keys);
    expect(removeKey(four, "people")).toBe(four);
  });

  it("addKey : ni doublon, ni page de l'en-tête, ni module en pause", () => {
    expect(addKey(four, "carte").keys).toEqual([...four.keys, "carte"]);
    expect(addKey(four, "people")).toBe(four);
    expect(addKey(four, "emails")).toBe(four);
    expect(addKey(four, "hub")).toBe(four);
  });

  it("moveKey déplace une section", () => {
    expect(moveKey(DEFAULT_NAV_LAYOUT, 0, 4).keys).toEqual([
      "people",
      "agent",
      "companies",
      "carte",
      "home",
    ]);
  });
});

describe("applyDrop", () => {
  const bar = (index: number) => ({ droppableId: "bar", index });
  const left = { droppableId: "top-left", index: 0 };
  const right = { droppableId: "top-right", index: 0 };

  it("une section glissée dans l'en-tête échange sa place", () => {
    const next = applyDrop(DEFAULT_NAV_LAYOUT, bar(4), right);
    expect(next.header).toBe("carte");
    expect(next.keys[4]).toBe("emails");
    expect(applyDrop(DEFAULT_NAV_LAYOUT, right, bar(0)).header).toBe("home");
  });

  it("déplacer le compte ou la page de l'en-tête change le côté du compte", () => {
    expect(applyDrop(DEFAULT_NAV_LAYOUT, left, right).accountSide).toBe("right");
    expect(applyDrop(DEFAULT_NAV_LAYOUT, right, left).accountSide).toBe("right");
  });

  it("ignore une section posée sur le compte, et le compte posé dans la barre", () => {
    expect(applyDrop(DEFAULT_NAV_LAYOUT, bar(0), left)).toBe(DEFAULT_NAV_LAYOUT);
    expect(applyDrop(DEFAULT_NAV_LAYOUT, left, bar(0))).toBe(DEFAULT_NAV_LAYOUT);
  });
});

type Targets = { items: { to: string }[]; groups?: { items: { to: string }[] }[] };
const allTargets = (s: Targets) => [
  ...s.items.map((i) => i.to),
  ...(s.groups ?? []).flatMap((g) => g.items.map((i) => i.to)),
];

describe("buildBar", () => {
  it("par défaut : accueil à gauche, agent au centre, le reste sous « Autre »", () => {
    const { bubble, main } = buildBar(DEFAULT_NAV_LAYOUT);
    expect(bubble).toBeNull();
    expect(main.map((s) => s.key)).toEqual([
      "home",
      "people",
      "agent",
      "companies",
      "carte",
      "other",
    ]);
    expect(allTargets(main[5]!)).toEqual(["/app/sequences", "/app/enrichment"]);
    expect(DEFAULT_NAV_LAYOUT.header).toBe("emails");
  });

  it("pages retirées dans « Autre », sans la page de l'en-tête ni module en pause", () => {
    const { bubble, main } = buildBar({
      ...DEFAULT_NAV_LAYOUT,
      keys: ["people", "companies", "carte"],
    });
    expect(bubble).toBeNull();
    const other = main[main.length - 1]!;
    expect(other.key).toBe("other");
    expect(allTargets(other)).toEqual(["/app/agent", "/app", "/app/sequences", "/app/enrichment"]);
    expect(isSectionActive(other, "/app")).toBe(true);
    expect(isSectionActive(other, "/app/people")).toBe(false);
    const home = buildBar(DEFAULT_NAV_LAYOUT).main.find((x) => x.key === "home")!;
    expect(isSectionActive(home, "/app")).toBe(true);
    expect(isSectionActive(home, "/app/people")).toBe(false);
  });
});
