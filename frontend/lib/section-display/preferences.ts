// frontend/lib/section-display/preferences.ts

import type { PeoplePreferences } from "@/lib/people/preferences";
import {
  readPeoplePreferences,
  writePeoplePreferences,
  PAGE_SIZE_OPTIONS,
} from "@/lib/people/preferences";

export type TableDensity = "comfortable" | "compact";
export type TableView = "table" | "cards";

export type GenericTablePrefs = {
  density: TableDensity;
  pageSize: number;
  view: TableView;
};

export type CompaniesSectionPrefs = GenericTablePrefs & {
  defaultIntent: "all" | "hot" | "warm" | "cold";
};

export const DEFAULT_GENERIC_TABLE_PREFS: GenericTablePrefs = {
  density: "comfortable",
  pageSize: 10,
  view: "table",
};

export const DEFAULT_COMPANIES_PREFS: CompaniesSectionPrefs = {
  ...DEFAULT_GENERIC_TABLE_PREFS,
  defaultIntent: "all",
};

const COMPANIES_PREFS_KEY = "leadcortex-companies-preferences-v1";

function coerce<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

function coerceBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function coercePageSize(v: unknown, fallback: number): number {
  return typeof v === "number" &&
    (PAGE_SIZE_OPTIONS as readonly number[]).includes(v)
    ? v
    : fallback;
}

export function readCompaniesPrefs(): CompaniesSectionPrefs {
  if (typeof window === "undefined") return DEFAULT_COMPANIES_PREFS;
  try {
    const raw = window.localStorage.getItem(COMPANIES_PREFS_KEY);
    if (!raw) return DEFAULT_COMPANIES_PREFS;
    const p = JSON.parse(raw) as Partial<CompaniesSectionPrefs> | null;
    if (!p || typeof p !== "object") return DEFAULT_COMPANIES_PREFS;
    return {
      density: coerce(p.density, ["comfortable", "compact"] as const, DEFAULT_COMPANIES_PREFS.density),
      pageSize: coercePageSize(p.pageSize, DEFAULT_COMPANIES_PREFS.pageSize),
      view: coerce(p.view, ["table", "cards"] as const, DEFAULT_COMPANIES_PREFS.view),
      defaultIntent: coerce(
        p.defaultIntent,
        ["all", "hot", "warm", "cold"] as const,
        DEFAULT_COMPANIES_PREFS.defaultIntent,
      ),
    };
  } catch {
    return DEFAULT_COMPANIES_PREFS;
  }
}

export function writeCompaniesPrefs(prefs: CompaniesSectionPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COMPANIES_PREFS_KEY, JSON.stringify(prefs));
  } catch {
  }
}

export { readPeoplePreferences, writePeoplePreferences };
export type { PeoplePreferences };

const densityLabel: Record<TableDensity, string> = {
  comfortable: "Confort",
  compact: "Compact",
};

const viewLabel: Record<TableView, string> = {
  table: "Tableau",
  cards: "Cartes",
};

export function summarizePeople(prefs: PeoplePreferences): string {
  return `${densityLabel[prefs.density]} · ${prefs.pageSize}/page · ${viewLabel[prefs.view]}`;
}

export function summarizeCompanies(prefs: CompaniesSectionPrefs): string {
  const intentLabel: Record<CompaniesSectionPrefs["defaultIntent"], string> = {
    all: "Toutes",
    hot: "Chaudes",
    warm: "Tièdes",
    cold: "Froides",
  };
  return `${densityLabel[prefs.density]} · ${prefs.pageSize}/page · ${intentLabel[prefs.defaultIntent]}`;
}
