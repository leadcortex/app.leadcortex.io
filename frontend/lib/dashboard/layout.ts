// frontend/lib/dashboard/layout.ts

import { DASH_SECTIONS, type DashSectionId, type SectionsPrefs } from "./sections";

export function buildSections<T extends { section: DashSectionId }>(
  widgets: T[],
  prefs: SectionsPrefs,
  extra: Partial<Record<DashSectionId, boolean>>,
): { id: DashSectionId; label: string; widgets: T[] }[] {
  return prefs.order
    .filter((id) => !prefs.hidden.includes(id))
    .map((id) => ({
      id,
      label: DASH_SECTIONS.find((s) => s.id === id)!.label,
      widgets: widgets.filter((w) => w.section === id),
    }))
    .filter((s) => s.widgets.length > 0 || extra[s.id]);
}
