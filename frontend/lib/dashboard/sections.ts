// frontend/lib/dashboard/sections.ts

import { useCallback, useEffect, useState } from "react";
import { isPausedRoute } from "@/lib/core/feature-flags";

export type DashSectionId = "prospects" | "companies" | "engagement" | "deals" | "workflows" | "agenda";

const ALL_DASH_SECTIONS: { id: DashSectionId; label: string; route?: string }[] = [
  { id: "prospects", label: "Prospects" },
  { id: "companies", label: "Entreprises" },
  { id: "engagement", label: "Engagement" },
  { id: "deals", label: "Opportunités", route: "/app/deals" },
  { id: "workflows", label: "Workflows", route: "/app/workflows" },
  { id: "agenda", label: "Tâches & rendez-vous", route: "/app/tasks" },
];

/** Sections du tableau de bord, sans celles des modules en pause (voir mis-de-cote/README.md). */
export const DASH_SECTIONS: { id: DashSectionId; label: string }[] = ALL_DASH_SECTIONS.filter(
  (section) => !isPausedRoute(section.route),
).map(({ id, label }) => ({ id, label }));

export type SectionsPrefs = { order: DashSectionId[]; hidden: DashSectionId[] };

export const DEFAULT_SECTIONS_PREFS: SectionsPrefs = {
  order: DASH_SECTIONS.map((s) => s.id),
  hidden: [],
};

export const DASHBOARD_SECTIONS_KEY = "leadcortex.dashboard.sections.v1";
const DASHBOARD_SECTIONS_EVENT = "lc:dashboard-sections";

function knownIds(value: unknown): DashSectionId[] {
  if (!Array.isArray(value)) return [];
  const known = value.filter((id): id is DashSectionId =>
    DEFAULT_SECTIONS_PREFS.order.includes(id as DashSectionId),
  );
  return [...new Set(known)];
}

export function sanitizeSectionsPrefs(raw: unknown): SectionsPrefs {
  const source = (raw ?? {}) as { order?: unknown; hidden?: unknown };
  const order = knownIds(source.order);
  return {
    order: [...order, ...DEFAULT_SECTIONS_PREFS.order.filter((id) => !order.includes(id))],
    hidden: knownIds(source.hidden),
  };
}

export function toggleSection(prefs: SectionsPrefs, id: DashSectionId): SectionsPrefs {
  const hidden = prefs.hidden.includes(id)
    ? prefs.hidden.filter((h) => h !== id)
    : [...prefs.hidden, id];
  return { ...prefs, hidden };
}

export function showAllSections(prefs: SectionsPrefs): SectionsPrefs {
  return { ...prefs, hidden: [] };
}

export function moveSection(prefs: SectionsPrefs, id: DashSectionId, dir: -1 | 1): SectionsPrefs {
  const from = prefs.order.indexOf(id);
  const to = from + dir;
  if (from < 0 || to < 0 || to >= prefs.order.length) return prefs;
  const order = [...prefs.order];
  [order[from], order[to]] = [order[to]!, order[from]!];
  return { ...prefs, order };
}

export function summarizeSections(prefs: SectionsPrefs): string {
  const total = DASH_SECTIONS.length;
  return `${total - prefs.hidden.length}/${total} sections affichées`;
}

export function readSectionsPrefs(): SectionsPrefs {
  if (typeof window === "undefined") return DEFAULT_SECTIONS_PREFS;
  try {
    const raw = window.localStorage.getItem(DASHBOARD_SECTIONS_KEY);
    return raw ? sanitizeSectionsPrefs(JSON.parse(raw)) : DEFAULT_SECTIONS_PREFS;
  } catch {
    return DEFAULT_SECTIONS_PREFS;
  }
}

export function writeSectionsPrefs(prefs: SectionsPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DASHBOARD_SECTIONS_KEY, JSON.stringify(prefs));
  } catch {
  }
  queueMicrotask(() => {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(DASHBOARD_SECTIONS_EVENT));
  });
}

export function useSectionsPrefs() {
  const [prefs, setPrefs] = useState<SectionsPrefs>(() => readSectionsPrefs());

  useEffect(() => {
    const sync = () => setPrefs(readSectionsPrefs());
    window.addEventListener(DASHBOARD_SECTIONS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(DASHBOARD_SECTIONS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const apply = useCallback((next: SectionsPrefs) => {
    setPrefs(next);
    writeSectionsPrefs(next);
  }, []);

  const toggle = useCallback(
    (id: DashSectionId) => apply(toggleSection(readSectionsPrefs(), id)),
    [apply],
  );
  const move = useCallback(
    (id: DashSectionId, dir: -1 | 1) => apply(moveSection(readSectionsPrefs(), id, dir)),
    [apply],
  );
  const reset = useCallback(() => apply(DEFAULT_SECTIONS_PREFS), [apply]);
  const showAll = useCallback(() => apply(showAllSections(readSectionsPrefs())), [apply]);

  return { prefs, toggle, move, reset, showAll };
}
