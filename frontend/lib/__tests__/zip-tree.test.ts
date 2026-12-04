// frontend/lib/__tests__/zip-tree.test.ts

import { describe, expect, it } from "vitest";
import { countFiles, zipTree } from "@/lib/files/zip-tree";

describe("zipTree", () => {
  it("crée les dossiers absents de l'archive, les range avant les fichiers et compte leur contenu", () => {
    const tree = zipTree([
      { path: "lisezmoi.txt", dir: false },
      { path: "docs/", dir: true },
      { path: "docs/a.pdf", dir: false },
      { path: "docs/img/b.png", dir: false },
      { path: "vide/", dir: true },
    ]);
    expect(tree.map((n) => n.path)).toEqual(["docs/", "vide/", "lisezmoi.txt"]);
    expect(tree[0]!.children.map((n) => n.path)).toEqual(["docs/img/", "docs/a.pdf"]);
    expect(countFiles(tree[0]!)).toBe(2);
    expect(countFiles(tree[1]!)).toBe(0);
  });
});
