// frontend/lib/__tests__/list-layout.test.ts

import { describe, expect, test } from "vitest";

import type { Lead } from "@/lib/data/mock-data";
import {
  addPage,
  applyGlobalPages,
  dropEmptyPages,
  flattenPages,
  globalPages,
  moveLeads,
  moveLeadsBefore,
  pruneEmptied,
  moveLead,
  moveLeadBefore,
  normalizePages,
  removePage,
  sortPages,
} from "@/lib/people/list-layout";

const pages = () => [
  { name: "", leadIds: ["a", "b"] },
  { name: "Décideurs", leadIds: ["c"] },
  { name: "", leadIds: [] },
];

describe("pages d'une liste", () => {
  test("au moins une page", () => {
    expect(normalizePages(undefined, ["x"])).toEqual([{ name: "", leadIds: ["x"] }]);
    expect(normalizePages([], [])).toHaveLength(1);
  });

  test("déplacer vers une autre page, y compris vide", () => {
    expect(moveLead(pages(), "a", 2).map((p) => p.leadIds)).toEqual([["b"], ["c"], ["a"]]);
    expect(moveLead(pages(), "c", 0, 0).map((p) => p.leadIds)).toEqual([["c", "a", "b"], [], []]);
    expect(moveLead(pages(), "a", 9)).toEqual(pages());
  });

  test("déplacer avant un autre prospect", () => {
    expect(moveLeadBefore(pages(), "a", "c").map((p) => p.leadIds)).toEqual([
      ["b"],
      ["a", "c"],
      [],
    ]);
    expect(moveLeadBefore(pages(), "b", "a").map((p) => p.leadIds)).toEqual([
      ["b", "a"],
      ["c"],
      [],
    ]);
  });

  test("ajouter et supprimer une page sans perdre de prospect", () => {
    expect(addPage(pages())).toHaveLength(4);
    const removed = removePage(pages(), 1);
    expect(removed.map((p) => p.leadIds)).toEqual([["a", "b", "c"], []]);
    expect(removePage(pages(), 0).map((p) => p.leadIds)).toEqual([["a", "b", "c"], []]);
    expect(removePage([{ name: "", leadIds: ["a"] }], 0)).toHaveLength(1);
    expect(flattenPages(removed)).toEqual(["a", "b", "c"]);
  });

  test("trier garde chaque prospect dans sa page", () => {
    const lead = (id: string, name: string, score: number | null) =>
      ({ id, name, score, company: "" }) as Lead;
    const byId = new Map([
      ["a", lead("a", "Zoé", 2)],
      ["b", lead("b", "Ana", 9)],
      ["c", lead("c", "Léa", null)],
    ]);
    const sorted = sortPages(pages(), byId, "name");
    expect(sorted.map((p) => p.leadIds)).toEqual([["b", "a"], ["c"], []]);
    expect(sortPages(pages(), byId, "score")[0]!.leadIds).toEqual(["b", "a"]);
  });
});

const ids = (p: { leadIds: string[] }[]) => p.map((x) => x.leadIds);
const lead = (id: string, page = 0) => ({ id, name: id, page }) as unknown as Lead;

describe("plusieurs prospects et pages vidées", () => {
  test("déplacer une sélection garde l'ordre affiché", () => {
    expect(ids(moveLeads(pages(), ["c", "a"], 2))).toEqual([["b"], [], ["a", "c"]]);
    expect(ids(moveLeadsBefore(pages(), ["c", "b"], "a"))).toEqual([["b", "c", "a"], [], []]);
    expect(moveLeadsBefore(pages(), ["a"], "a")).toEqual(pages());
  });

  test("une page vidée par un déplacement disparaît, une page créée vide reste", () => {
    const before = pages();
    const after = moveLeads(before, ["c"], 0);
    expect(ids(pruneEmptied(before, after))).toEqual([["a", "b", "c"], []]);
    expect(ids(dropEmptyPages(after))).toEqual([["a", "b", "c"]]);
  });
});

describe("pages de « Tous les prospects »", () => {
  test("automatiques tant qu'aucune page n'est rangée", () => {
    const leads = ["a", "b", "c"].map((id) => lead(id));
    expect(ids(globalPages(leads, 2))).toEqual([["a", "b"], ["c"]]);
    expect(ids(globalPages([], 2))).toEqual([[]]);
  });

  test("rangées : regroupées par page, dans l'ordre", () => {
    const leads = [lead("a", 1), lead("b", 0), lead("c", 3)];
    expect(ids(globalPages(leads, 50))).toEqual([["b"], ["a"], ["c"]]);
  });

  test("appliquer des pages renumérote et ignore les pages vides", () => {
    const leads = ["a", "b", "c"].map((id) => lead(id));
    const out = applyGlobalPages(leads, [
      { name: "", leadIds: ["c"] },
      { name: "", leadIds: [] },
      { name: "", leadIds: ["a"] },
    ]);
    expect(out.map((l) => [l.id, l.page])).toEqual([
      ["c", 0],
      ["a", 1],
      ["b", 1],
    ]);
    expect(applyGlobalPages(leads, [{ name: "", leadIds: ["b"] }]).map((l) => l.page)).toEqual([
      0, 0, 0,
    ]);
  });
});
