import { describe, expect, it } from "vitest";

import { syncInputSchema } from "@server/crm/crm-schemas";
import {
  assignPositions,
  chunkOperations,
  computeCrmDiff,
  hashRecord,
  type SyncedSnapshot,
} from "../state/crm-sync-core";

const lead = (id: string, name = id) => ({
  id,
  name,
  title: "CEO",
  company: "Acme",
  industry: "SaaS",
  location: "Paris",
  status: "queued" as const,
  score: null,
});

function isStrictlyDecreasing(values: number[]) {
  return values.every((v, i) => i === 0 || values[i - 1]! > v);
}

describe("assignPositions", () => {
  it("numérote une liste neuve en ordre décroissant", () => {
    const result = assignPositions(["a", "b", "c"], new Map());
    expect(isStrictlyDecreasing(result)).toBe(true);
  });

  it("ne change qu'un élément quand on en ajoute un en tête", () => {
    const prev = new Map([
      ["a", 3],
      ["b", 2],
      ["c", 1],
    ]);
    const result = assignPositions(["new", "a", "b", "c"], prev);
    expect(result.slice(1)).toEqual([3, 2, 1]);
    expect(result[0]).toBeGreaterThan(3);
  });

  it("ne change qu'un élément quand on déplace le dernier en tête", () => {
    const prev = new Map([
      ["a", 4],
      ["b", 3],
      ["c", 2],
      ["d", 1],
    ]);
    const ids = ["d", "a", "b", "c"];
    const result = assignPositions(ids, prev);
    expect(isStrictlyDecreasing(result)).toBe(true);
    const changed = ids.filter((id, i) => prev.get(id) !== result[i]);
    expect(changed).toEqual(["d"]);
  });

  it("insère entre deux éléments existants", () => {
    const prev = new Map([
      ["a", 2],
      ["b", 1],
    ]);
    const result = assignPositions(["a", "x", "b"], prev);
    expect(result).toEqual([2, 1.5, 1]);
  });
});

describe("computeCrmDiff", () => {
  it("envoie tout lors du premier import", () => {
    const diff = computeCrmDiff("lead", [lead("l1"), lead("l2")], new Map());
    expect(diff.upserts.map((u) => u.id)).toEqual(["l1", "l2"]);
    expect(diff.deletes).toEqual([]);
    expect(diff.upserts[0]!.data).not.toHaveProperty("id");
  });

  it("ne renvoie rien si rien n'a changé, et détecte modifications et suppressions", () => {
    const items = [lead("l1"), lead("l2"), lead("l3")];
    const synced: SyncedSnapshot = new Map(
      items.map((item, i) => [item.id, { hash: hashRecord(item), position: 3 - i }]),
    );
    expect(computeCrmDiff("lead", items, synced).upserts).toEqual([]);

    const next = [lead("l1", "Nouveau nom"), lead("l3")];
    const diff = computeCrmDiff("lead", next, synced);
    expect(diff.upserts.map((u) => u.id)).toEqual(["l1"]);
    expect(diff.deletes).toEqual([{ kind: "lead", id: "l2" }]);
  });

  it("met de côté les éléments invalides au lieu de bloquer la synchro", () => {
    const bad = { ...lead("l1"), status: "piraté" };
    const evil = { ...lead("l2"), avatarUrl: "javascript:alert(1)" };
    const diff = computeCrmDiff("lead", [bad, evil, lead("l3")], new Map());
    expect(diff.invalid.map((i) => i.id)).toEqual(["l1", "l2"]);
    expect(diff.upserts.map((u) => u.id)).toEqual(["l3"]);
  });

  it("retire les champs inconnus", () => {
    const withExtra = { ...lead("l1"), userId: "autre" };
    const diff = computeCrmDiff("lead", [withExtra], new Map());
    expect(diff.upserts[0]!.data).not.toHaveProperty("userId");
  });
});

describe("chunkOperations / syncInputSchema", () => {
  it("découpe en lots acceptés par le serveur", () => {
    const items = Array.from({ length: 250 }, (_, i) => lead(`l${i}`));
    const diff = computeCrmDiff("lead", items, new Map());
    const batches = chunkOperations(diff.upserts, [], { maxOps: 100, maxBytes: 900_000 });
    expect(batches.map((b) => b.upserts.length)).toEqual([100, 100, 50]);
    for (const batch of batches) expect(syncInputSchema.safeParse(batch).success).toBe(true);
  });

  it("refuse un lot trop gros ou un type inconnu", () => {
    const items = Array.from({ length: 101 }, (_, i) => lead(`l${i}`));
    const diff = computeCrmDiff("lead", items, new Map());
    expect(syncInputSchema.safeParse({ upserts: diff.upserts }).success).toBe(false);
    expect(syncInputSchema.safeParse({ deletes: [{ kind: "users", id: "x" }] }).success).toBe(
      false,
    );
  });
});
