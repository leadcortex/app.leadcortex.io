// frontend/lib/companies/company-sync.ts
// Passage entre les entreprises de l'écran et celles du serveur. L'écran affiche « — »
// pour un champ vide ; le serveur stocke "". Un lien invalide est laissé de côté plutôt
// que de faire échouer tout l'enregistrement.

import type { Company } from "@/lib/data/mock-data";
import { createCompany, listCompanies } from "@server/companies/companies.functions";
import {
  companyInputSchema,
  companyPatchSchema,
  type CompanyInput,
  type CompanyPage,
  type CompanyPatch,
  type Company as ServerCompany,
} from "@shared/domain/company";

export const LEGACY_COMPANIES_KEY = "leadcortex-anciennes-entreprises";

const DISPLAY_FIELDS = ["industry", "location", "size", "revenue"] as const;
const LINKS = ["companyLogoUrl", "linkedin", "website"] as const;

const plain = (value: string | undefined) => (!value || value.trim() === "—" ? "" : value.trim());

export function companyFromServer(c: ServerCompany): Company {
  const next: Company = { ...c };
  for (const key of DISPLAY_FIELDS) next[key] = c[key] || "—";
  return next;
}

/** Champs acceptés par le serveur ; les liens invalides sont retirés. */
export function toCompanyInput(c: Partial<Company>): CompanyInput {
  const input: CompanyInput = {
    name: (c.name ?? "").trim().slice(0, 200),
    domain: plain(c.domain).slice(0, 200),
    employees: Math.max(0, Math.floor(c.employees ?? 0)),
    intent: c.intent ?? "warm",
    saved: c.saved ?? false,
    tags: c.tags ?? [],
  };
  for (const key of DISPLAY_FIELDS) input[key] = plain(c[key]).slice(0, 200);
  if (c.description) input.description = c.description;
  if (c.notes) input.notes = c.notes;
  for (const key of LINKS) {
    const link = c[key]?.trim();
    if (link && companyInputSchema.shape[key].safeParse(link).success) input[key] = link;
  }
  return input;
}

/** Seulement les champs modifiés ; undefined sur un lien ou un texte libre = l'effacer. */
export function toCompanyPatch(patch: Partial<Company>): CompanyPatch {
  const out: CompanyPatch = {};
  if (patch.name !== undefined) out.name = patch.name.trim().slice(0, 200);
  if (patch.domain !== undefined) out.domain = plain(patch.domain).slice(0, 200);
  for (const key of DISPLAY_FIELDS) {
    if (key in patch) out[key] = plain(patch[key]).slice(0, 200);
  }
  if (patch.employees !== undefined) out.employees = Math.max(0, Math.floor(patch.employees));
  if (patch.intent !== undefined) out.intent = patch.intent;
  if (patch.saved !== undefined) out.saved = patch.saved;
  if (patch.tags !== undefined) out.tags = patch.tags;
  for (const key of ["description", "notes"] as const) {
    if (key in patch) out[key] = patch[key] || null;
  }
  for (const key of LINKS) {
    if (!(key in patch)) continue;
    const link = patch[key]?.trim();
    if (!link) out[key] = null;
    else if (companyPatchSchema.shape[key].safeParse(link).success) out[key] = link;
  }
  return out;
}

export async function fetchAllCompanies(): Promise<Company[]> {
  const all: Company[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page: CompanyPage = await listCompanies({ data: { limit: 100, offset } });
    all.push(...page.companies.map(companyFromServer));
    offset = page.nextOffset;
  }
  return all;
}

/**
 * Envoie une fois au serveur les entreprises gardées dans le navigateur, sauf celles
 * dont le nom y est déjà. Chaque envoi réussi est retiré de la clé : un échec (quota,
 * réseau) laisse le reste pour le prochain chargement, sans doublon.
 */
export async function migrateLocalCompanies(existing: Company[]): Promise<Company[]> {
  let legacy: Company[];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(LEGACY_COMPANIES_KEY) ?? "null");
    if (!Array.isArray(parsed)) return [];
    legacy = parsed.filter(
      (c): c is Company => !!c && typeof c === "object" && typeof c.name === "string",
    );
  } catch {
    window.localStorage.removeItem(LEGACY_COMPANIES_KEY);
    return [];
  }
  const known = new Set(existing.map((c) => c.name.trim().toLowerCase()));
  const created: Company[] = [];
  while (legacy.length) {
    const c = legacy[0];
    const key = c.name.trim().toLowerCase();
    if (key && !known.has(key)) {
      created.push(companyFromServer(await createCompany({ data: toCompanyInput(c) })));
      known.add(key);
    }
    legacy.shift();
    window.localStorage.setItem(LEGACY_COMPANIES_KEY, JSON.stringify(legacy));
  }
  window.localStorage.removeItem(LEGACY_COMPANIES_KEY);
  return created;
}
