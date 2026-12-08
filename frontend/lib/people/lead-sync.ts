// frontend/lib/people/lead-sync.ts
// Pont entre le store (cache en mémoire) et l'API serveur des prospects,
// seule source de vérité. Aucun prospect n'est gardé dans le navigateur.

import {
  LEAD_IMPORT_MAX,
  LEAD_PAGE_MAX,
  leadPatchSchema,
  toLeadInput,
  type LeadPage,
  type LeadPatch,
  type ParsedLeadInput,
} from "@shared/domain/lead";
import {
  bulkUpdateLeads,
  createLead,
  importLeads,
  listLeads,
  purgeLeads,
  restoreLeads,
  trashLeads,
  updateLead,
} from "@server/prospects/prospects.functions";
import { reorderLeads, setLeadsLayout } from "@server/prospects/lead-lists.functions";

import type { Lead } from "@/lib/data/mock-data";

// shortcut: tout est chargé en mémoire jusqu'à 5 000 prospects ; au-delà, passer
// la liste en pagination serveur (filtres et recherche côté serveur).
export const LEAD_LOAD_CAP = 5_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isServerId = (id: string) => UUID.test(id);

const NULLABLE = new Set([
  "email",
  "phone",
  "signal",
  "stage",
  "avatarUrl",
  "companyLogoUrl",
  "linkedin",
  "website",
  "notes",
  "nextFollowUpAt",
]);
const FIELD_LABELS: Record<string, string> = {
  name: "nom",
  email: "email",
  linkedin: "LinkedIn",
  website: "site web",
  avatarUrl: "photo",
  companyLogoUrl: "logo",
  score: "score",
  tags: "tags",
  notes: "notes",
};

/** Ajoute https:// à un lien saisi sans protocole (« linkedin.com/in/x »). */
export function withScheme(value: string): string {
  const trimmed = value.trim();
  return /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed) ? `https://${trimmed}` : trimmed;
}

/** Traduit une modification de l'interface en patch serveur validé. */
export function toServerPatch(patch: Partial<Lead>): LeadPatch {
  const draft: Record<string, unknown> = {};
  for (const key of Object.keys(leadPatchSchema.shape)) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
    let value = (patch as Record<string, unknown>)[key];
    if (typeof value === "string" && (key === "linkedin" || key === "website")) {
      value = withScheme(value);
    }
    if (value === undefined || (value === "" && NULLABLE.has(key) && key !== "notes")) {
      if (NULLABLE.has(key)) draft[key] = null;
      continue;
    }
    draft[key] = value;
  }
  const result = leadPatchSchema.safeParse(draft);
  if (result.success) return result.data;
  const field = String(result.error.issues[0]?.path[0] ?? "");
  throw new Error(`Valeur refusée : ${FIELD_LABELS[field] ?? field}.`);
}

export function toServerInput(lead: Partial<Lead>): ParsedLeadInput {
  const input = toLeadInput(lead as Record<string, unknown>);
  if (!input) throw new Error("Le nom du prospect est obligatoire.");
  return input;
}

export async function fetchAllLeads(trash = false): Promise<Lead[]> {
  const all: Lead[] = [];
  let offset: number | null = 0;
  while (offset !== null && all.length < LEAD_LOAD_CAP) {
    const page: LeadPage = await listLeads({ data: { limit: LEAD_PAGE_MAX, offset, trash } });
    all.push(...page.leads);
    offset = page.nextOffset;
  }
  return all;
}

export const serverCreateLead = (input: ParsedLeadInput) => createLead({ data: input });
export const serverUpdateLead = (id: string, patch: LeadPatch) =>
  updateLead({ data: { id, patch } });
export const serverBulkUpdate = (ids: string[], patch: Pick<LeadPatch, "stage" | "saved">) =>
  bulkUpdateLeads({ data: { ids, patch } });
export const serverTrash = (ids: string[]) => trashLeads({ data: { ids } });
export const serverRestore = (ids: string[]) => restoreLeads({ data: { ids } });
export const serverPurge = (ids: string[]) => purgeLeads({ data: { ids } });

/** Import par lots (le serveur refuse plus de 200 lignes par envoi). */
export async function serverImport(
  inputs: ParsedLeadInput[],
  onProgress?: (done: number) => void,
): Promise<{ created: Lead[]; duplicates: number }> {
  const created: Lead[] = [];
  let duplicates = 0;
  for (let index = 0; index < inputs.length; index += LEAD_IMPORT_MAX) {
    const batch = inputs.slice(index, index + LEAD_IMPORT_MAX);
    const result = await importLeads({ data: { leads: batch } });
    created.push(...result.created);
    duplicates += result.duplicates;
    onProgress?.(Math.min(index + batch.length, inputs.length));
  }
  return { created, duplicates };
}

/** Message d'erreur montrable : celui du serveur s'il est en français, sinon générique. */
export function errorMessage(error: unknown, fallback = "L'enregistrement a échoué."): string {
  const message = error instanceof Error ? error.message : "";
  return /^[A-ZÀ-Ý][^{}<>]{3,160}$/.test(message) && !/fetch|network|json/i.test(message)
    ? message
    : fallback;
}

/** Ordre « Manuel » enregistré en base (les prospects pas encore créés côté serveur sont ignorés). */
export const serverReorderLeads = (ids: string[]) =>
  reorderLeads({ data: { leadIds: ids.filter(isServerId) } });

/** Pages de « Tous les prospects » : une seule page = pages automatiques. */
export const serverLeadsLayout = (pages: string[][]) =>
  setLeadsLayout({ data: { pages: pages.map((ids) => ids.filter(isServerId)) } });
