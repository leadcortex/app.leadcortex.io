// frontend/lib/section-display/preferences.ts

import type { PeoplePreferences } from "@/lib/people/preferences";
import { readPeoplePreferences, writePeoplePreferences } from "@/lib/people/preferences";

export { readPeoplePreferences, writePeoplePreferences };
export type { PeoplePreferences };

const densityLabel: Record<PeoplePreferences["density"], string> = {
  comfortable: "Confort",
  compact: "Compact",
};

const viewLabel: Record<PeoplePreferences["view"], string> = {
  table: "Tableau",
  cards: "Cartes",
};

export function summarizePeople(prefs: PeoplePreferences): string {
  return `${densityLabel[prefs.density]} · ${prefs.pageSize}/page · ${viewLabel[prefs.view]}`;
}
