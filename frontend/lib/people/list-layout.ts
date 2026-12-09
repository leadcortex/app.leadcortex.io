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

/** Déplace plusieurs prospects (dans leur ordre d'affichage) vers la page `toPage`. */
export function moveLeads(
  pages: ListPage[],
  leadIds: string[],
  toPage: number,
  toIndex?: number,
): ListPage[] {
  if (toPage < 0 || toPage >= pages.length || leadIds.length === 0) return pages;
  const moving = new Set(leadIds);
  const ordered = flattenPages(pages).filter((id) => moving.has(id));
  const next = pages.map((p) => ({ ...p, leadIds: p.leadIds.filter((id) => !moving.has(id)) }));
  const target = next[toPage]!.leadIds;
  const at = toIndex === undefined ? target.length : Math.max(0, Math.min(toIndex, target.length));
  target.splice(at, 0, ...ordered);
  return next;
}

/** Place plusieurs prospects juste avant `beforeId` (dans la page de celui-ci). */
export function moveLeadsBefore(
  pages: ListPage[],
  leadIds: string[],
  beforeId: string,
): ListPage[] {
  if (leadIds.includes(beforeId)) return pages;
  const page = pages.findIndex((p) => p.leadIds.includes(beforeId));
  if (page === -1) return pages;
  const moving = new Set(leadIds);
  const index = pages[page]!.leadIds.filter((id) => !moving.has(id)).indexOf(beforeId);
  return moveLeads(pages, leadIds, page, index);
}

/**
 * Retire les pages vidées par un déplacement (non vides avant, vides après).
 * Une page créée vide reste : elle attend la fermeture du Tableur.
 */
export function pruneEmptied(before: ListPage[], after: ListPage[]): ListPage[] {
  if (after.length !== before.length) return after;
  const kept = after.filter((p, i) => p.leadIds.length > 0 || before[i]!.leadIds.length === 0);
  return kept.length ? kept : [after[0]!];
}

/** Sans les pages vides (au moins une page reste). */
export function dropEmptyPages(pages: ListPage[]): ListPage[] {
  const kept = pages.filter((p) => p.leadIds.length > 0);
  return kept.length ? kept : [pages[0] ?? { name: "", leadIds: [] }];
}

/**
 * Pages de « Tous les prospects ». Tant qu'aucun prospect n'a de page (> 0), les pages
 * sont automatiques : `pageSize` prospects chacune. Sinon chaque prospect est dans sa page.
 */
export function globalPages(leads: Lead[], pageSize: number): ListPage[] {
  const size = Math.max(1, pageSize);
  if (!leads.some((l) => (l.page ?? 0) > 0)) {
    const pages: ListPage[] = [];
    for (let i = 0; i < leads.length; i += size)
      pages.push({ name: "", leadIds: leads.slice(i, i + size).map((l) => l.id) });
    return pages.length ? pages : [{ name: "", leadIds: [] }];
  }
  const groups = new Map<number, string[]>();
  for (const l of leads) {
    const p = l.page ?? 0;
    const ids = groups.get(p) ?? [];
    ids.push(l.id);
    groups.set(p, ids);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, leadIds]) => ({ name: "", leadIds }));
}

/** Applique des pages globales aux prospects : ordre et numéro de page (local). */
export function applyGlobalPages(leads: Lead[], pages: ListPage[]): Lead[] {
  const byId = new Map(leads.map((l) => [l.id, l]));
  const placed = new Set<string>();
  const single = pages.filter((p) => p.leadIds.length).length <= 1;
  const next: Lead[] = [];
  let index = 0;
  for (const p of pages) {
    if (!p.leadIds.length) continue;
    for (const id of p.leadIds) {
      const l = byId.get(id);
      if (!l || placed.has(id)) continue;
      placed.add(id);
      next.push({ ...l, page: single ? 0 : index });
    }
    index++;
  }
  const last = single ? 0 : Math.max(0, index - 1);
  for (const l of leads) if (!placed.has(l.id)) next.push({ ...l, page: last });
  return next;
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
