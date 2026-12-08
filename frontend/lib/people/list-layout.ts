// frontend/lib/people/list-layout.ts
// Mise en page d'une liste de prospects : des pages (séparées par une ligne fixe à l'écran,
// invisibles dans le CSV) qui contiennent chacune un nombre libre de prospects.
// Fonctions pures : l'interface et, plus tard, l'agent IA s'en servent pour réorganiser.

import type { Lead } from "@/lib/data/mock-data";

export type ListPage = { name: string; leadIds: string[] };

/** Toujours au moins une page. */
export const normalizePages = (pages: ListPage[] | undefined, leadIds: string[] = []) =>
  pages?.length ? pages : [{ name: "", leadIds }];

export const flattenPages = (pages: ListPage[]) => pages.flatMap((p) => p.leadIds);

/** Déplace un prospect vers la page `toPage`, à la position `toIndex` (fin si absent). */
export function moveLead(
  pages: ListPage[],
  leadId: string,
  toPage: number,
  toIndex?: number,
): ListPage[] {
  if (toPage < 0 || toPage >= pages.length) return pages;
  const next = pages.map((p) => ({ ...p, leadIds: p.leadIds.filter((id) => id !== leadId) }));
  const target = next[toPage]!.leadIds;
  const at = toIndex === undefined ? target.length : Math.max(0, Math.min(toIndex, target.length));
  target.splice(at, 0, leadId);
  return next;
}

/** Déplace `leadId` juste avant `beforeId` (dans la page de celui-ci). */
export function moveLeadBefore(pages: ListPage[], leadId: string, beforeId: string): ListPage[] {
  if (leadId === beforeId) return pages;
  const without = pages.map((p) => ({ ...p, leadIds: p.leadIds.filter((id) => id !== leadId) }));
  const page = without.findIndex((p) => p.leadIds.includes(beforeId));
  if (page === -1) return pages;
  return moveLead(without, leadId, page, without[page]!.leadIds.indexOf(beforeId));
}

export const addPage = (pages: ListPage[], name = ""): ListPage[] => [
  ...pages,
  { name, leadIds: [] },
];

/** Supprime une page : ses prospects rejoignent la page précédente (ou la suivante). */
export function removePage(pages: ListPage[], index: number): ListPage[] {
  if (pages.length <= 1 || index < 0 || index >= pages.length) return pages;
  const into = index === 0 ? 1 : index - 1;
  const next = pages.map((p) => ({ ...p, leadIds: [...p.leadIds] }));
  const moved = next[index]!.leadIds;
  if (into < index) next[into]!.leadIds.push(...moved);
  else next[into]!.leadIds.unshift(...moved);
  next.splice(index, 1);
  return next;
}

export type SortKey = "score" | "name" | "company";

export const SORT_LABELS: Record<SortKey, string> = {
  score: "Score",
  name: "Nom",
  company: "Entreprise",
};

export function compareLeads(key: SortKey): (a: Lead, b: Lead) => number {
  if (key === "score") return (a, b) => (b.score ?? -1) - (a.score ?? -1);
  if (key === "company") return (a, b) => (a.company || "").localeCompare(b.company || "", "fr");
  return (a, b) => a.name.localeCompare(b.name, "fr");
}

/** Trie les prospects à l'intérieur de chaque page ; les pages restent à leur place. */
export function sortPages(pages: ListPage[], byId: Map<string, Lead>, key: SortKey): ListPage[] {
  const cmp = compareLeads(key);
  return pages.map((p) => ({
    ...p,
    leadIds: [...p.leadIds].sort((a, b) => {
      const la = byId.get(a);
      const lb = byId.get(b);
      return la && lb ? cmp(la, lb) : 0;
    }),
  }));
}
