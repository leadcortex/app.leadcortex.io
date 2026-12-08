// frontend/lib/__tests__/list-layout.test.ts

import { describe, expect, test } from "vitest";

import type { Lead } from "@/lib/data/mock-data";
import {
  addPage,
  flattenPages,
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
