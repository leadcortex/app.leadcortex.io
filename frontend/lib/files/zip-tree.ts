// frontend/lib/files/zip-tree.ts
// Arborescence d'une archive à partir des chemins : certaines archives n'ont pas
// d'entrée pour leurs dossiers.

export type ZipNode<T> = {
  name: string;
  path: string;
  /** Absent pour un dossier. */
  file?: T;
  children: ZipNode<T>[];
};

export function zipTree<T extends { path: string; dir: boolean }>(entries: T[]): ZipNode<T>[] {
  const root: ZipNode<T> = { name: "", path: "", children: [] };
  for (const entry of entries) {
    const parts = entry.path.split("/").filter(Boolean);
    let node = root;
    parts.forEach((name, i) => {
      const isFile = i === parts.length - 1 && !entry.dir;
      const path = parts.slice(0, i + 1).join("/") + (isFile ? "" : "/");
      let next = node.children.find((c) => c.path === path);
      if (!next) {
        next = { name, path, children: [], ...(isFile ? { file: entry } : {}) };
        node.children.push(next);
      }
      node = next;
    });
  }
  // Dossiers d'abord, puis par nom.
  const sort = (nodes: ZipNode<T>[]) => {
    nodes.sort((a, b) => Number(!!a.file) - Number(!!b.file) || a.name.localeCompare(b.name, "fr"));
    nodes.forEach((n) => sort(n.children));
  };
  sort(root.children);
  return root.children;
}

export function countFiles<T>(node: ZipNode<T>): number {
  return node.file ? 1 : node.children.reduce((sum, c) => sum + countFiles(c), 0);
}
