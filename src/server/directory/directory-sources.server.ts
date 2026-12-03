// src/server/directory/directory-sources.server.ts
//
// Registres publics gratuits interrogés à la demande :
// - France : API Recherche d'entreprises (SIRENE, Licence Ouverte, usage commercial permis).
// - USA : SEC EDGAR (sociétés cotées, domaine public, User-Agent obligatoire).
// - Monde : GLEIF (identifiants LEI, CC0).
// Aucune donnée Google Maps (conditions d'utilisation : stockage interdit).

import type { CompanyResult, DirectoryCountry } from "../../shared/domain/directory";
import { normalizeCompanyName } from "../../shared/domain/directory";

/** Fiche trouvée, avec ce qu'il faut savoir pour décider si on la garde. */
export type SourceCompany = CompanyResult & {
  postalCode: string;
  region: string;
  /** false : personne physique ou diffusion partielle SIRENE → affichée, jamais enregistrée. */
  storable: boolean;
};

type Fetcher = typeof fetch;

const SIRENE_API = "https://recherche-entreprises.api.gouv.fr/search";
const GLEIF_API = "https://api.gleif.org/api/v1/lei-records";
const SEC_TICKERS = "https://www.sec.gov/files/company_tickers.json";
const SEC_SUBMISSIONS = "https://data.sec.gov/submissions";
const TIMEOUT_MS = 6000;
const SEC_TICKERS_TTL_MS = 24 * 60 * 60 * 1000;
const SEC_DETAILS_MAX = 5;

function secUserAgent(): string {
  // La SEC exige un User-Agent qui identifie l'application et un contact.
  return process.env.SEC_USER_AGENT?.trim() || "LeadCortex app.leadcortex.io";
}

async function getJson<T>(
  fetcher: Fetcher,
  url: string,
  headers: Record<string, string>,
): Promise<T> {
  const response = await fetcher(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

// ---------------------------------------------------------------- SIRENE

const TRANCHE_RANGES: Record<string, { size: string; min: number }> = {
  "00": { size: "0", min: 0 },
  "01": { size: "1-2", min: 1 },
  "02": { size: "3-5", min: 3 },
  "03": { size: "6-9", min: 6 },
  "11": { size: "10-19", min: 10 },
  "12": { size: "20-49", min: 20 },
  "21": { size: "50-99", min: 50 },
  "22": { size: "100-199", min: 100 },
  "31": { size: "200-249", min: 200 },
  "32": { size: "250-499", min: 250 },
  "41": { size: "500-999", min: 500 },
  "42": { size: "1K-2K", min: 1000 },
  "51": { size: "2K-5K", min: 2000 },
  "52": { size: "5K-10K", min: 5000 },
  "53": { size: "10K+", min: 10000 },
};

/** Sections NAF (niveau le plus large) : un libellé pour toutes les activités. */
const NAF_SECTIONS: Record<string, string> = {
  A: "Agriculture, sylviculture et pêche",
  B: "Industries extractives",
  C: "Industrie manufacturière",
  D: "Énergie",
  E: "Eau, déchets et dépollution",
  F: "Construction",
  G: "Commerce",
  H: "Transports et entreposage",
  I: "Hébergement et restauration",
  J: "Information et communication",
  K: "Finance et assurance",
  L: "Immobilier",
  M: "Activités spécialisées, scientifiques et techniques",
  N: "Services administratifs et de soutien",
  O: "Administration publique",
  P: "Enseignement",
  Q: "Santé humaine et action sociale",
  R: "Arts, spectacles et loisirs",
  S: "Autres services",
  T: "Ménages employeurs",
  U: "Activités extraterritoriales",
};

const NAF_LABELS: Record<string, string> = {
  "62.01Z": "Programmation informatique",
  "62.02A": "Conseil en systèmes informatiques",
  "62.02B": "Tierce maintenance informatique",
  "63.11Z": "Traitement de données / hébergement",
  "64.19Z": "Autres intermédiations monétaires",
  "64.92Z": "Autres activités de crédit",
  "66.19B": "Autres activités auxiliaires de services financiers",
  "70.22Z": "Conseil pour les affaires et la gestion",
  "46.51Z": "Commerce de gros d'ordinateurs",
  "47.91B": "Vente à distance sur catalogue spécialisé",
  "55.10Z": "Hôtels et hébergement similaire",
  "56.10A": "Restauration traditionnelle",
  "41.20A": "Construction de maisons individuelles",
  "43.21A": "Travaux d'installation électrique",
  "49.41A": "Transports routiers de fret interurbains",
  "86.21Z": "Activité des médecins généralistes",
};

const CATEGORY_LABELS: Record<string, string> = {
  PME: "PME",
  ETI: "ETI",
  GE: "Grande entreprise",
  TPE: "TPE",
};

export type RawSirene = {
  siren?: string;
  nom_complet?: string;
  nom_raison_sociale?: string;
  nature_juridique?: string | null;
  section_activite_principale?: string | null;
  activite_principale?: string | null;
  tranche_effectif_salarie?: string | null;
  categorie_entreprise?: string | null;
  etat_administratif?: string;
  date_creation?: string | null;
  statut_diffusion?: string | null;
  complements?: { est_entrepreneur_individuel?: boolean | null } | null;
  siege?: {
    activite_principale?: string;
    code_postal?: string | null;
    commune?: string | null;
    libelle_commune?: string | null;
    region?: string | null;
    statut_diffusion_etablissement?: string | null;
  } | null;
};

export function mapSirene(raw: RawSirene): SourceCompany | null {
  const siren = raw.siren?.trim();
  const name = (raw.nom_complet ?? raw.nom_raison_sociale ?? "").trim();
  if (!siren || !/^\d{9}$/.test(siren) || !name) return null;

  const siege = raw.siege ?? {};
  const partial = raw.statut_diffusion === "P" || siege.statut_diffusion_etablissement === "P";
  const individual =
    raw.complements?.est_entrepreneur_individuel === true || raw.nature_juridique === "1000";
  const code = siege.activite_principale ?? raw.activite_principale ?? "";
  const section = raw.section_activite_principale ?? "";
  const tranche = TRANCHE_RANGES[raw.tranche_effectif_salarie ?? ""];
  // Diffusion partielle : la personne a demandé que son adresse ne soit pas publiée.
  const city = partial ? "" : (siege.libelle_commune ?? siege.commune ?? "").trim();
  const postalCode = partial ? "" : (siege.code_postal ?? "").trim();
  const location = city && postalCode ? `${city} (${postalCode})` : city || postalCode || "—";

  return {
    id: siren,
    name,
    domain: null,
    industry: NAF_LABELS[code] ?? NAF_SECTIONS[section] ?? (code || "—"),
    industryCode: code,
    location,
    city,
    postalCode,
    region: partial ? "" : (siege.region ?? ""),
    countryCode: "FR",
    employees: tranche?.min ?? 0,
    size: tranche?.size ?? "—",
    category: CATEGORY_LABELS[raw.categorie_entreprise ?? ""] ?? "—",
    active: raw.etat_administratif !== "C",
    createdAt: raw.date_creation ?? null,
    source: "SIRENE",
    sourceUrl: `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`,
    storable: !partial && !individual,
  };
}

export async function searchSirene(
  query: string,
  limit: number,
  fetcher: Fetcher = fetch,
): Promise<SourceCompany[]> {
  const params = new URLSearchParams({
    q: query,
    per_page: String(Math.min(limit, 25)),
    page: "1",
  });
  const json = await getJson<{ results?: RawSirene[] }>(fetcher, `${SIRENE_API}?${params}`, {
    Accept: "application/json",
    "User-Agent": "LeadCortex/1.0",
  });
  return (json.results ?? []).flatMap((raw) => mapSirene(raw) ?? []);
}

// ---------------------------------------------------------------- GLEIF

export type RawGleif = {
  id?: string;
  attributes?: {
    entity?: {
      legalName?: { name?: string };
      legalAddress?: { city?: string; country?: string; postalCode?: string; region?: string };
      jurisdiction?: string;
      category?: string;
      creationDate?: string;
      status?: string;
    };
    registration?: { status?: string };
  };
};

export function mapGleif(raw: RawGleif): SourceCompany | null {
  const entity = raw.attributes?.entity;
  const lei = raw.id?.trim();
  const name = entity?.legalName?.name?.trim();
  if (!entity || !lei || !/^[A-Z0-9]{20}$/.test(lei) || !name) return null;
  const city = entity.legalAddress?.city ?? "";
  const countryCode = (entity.legalAddress?.country ?? entity.jurisdiction ?? "").slice(0, 2);
  return {
    id: `GLEIF:${lei}`,
    name,
    domain: null,
    industry: "—",
    industryCode: "",
    location: [city, countryCode].filter(Boolean).join(", ") || "—",
    city,
    postalCode: entity.legalAddress?.postalCode ?? "",
    region: entity.legalAddress?.region ?? "",
    countryCode,
    employees: 0,
    size: "—",
    category: entity.category ?? "Entité LEI",
    active: entity.status === "ACTIVE" && raw.attributes?.registration?.status === "ISSUED",
    createdAt: entity.creationDate?.slice(0, 10) ?? null,
    source: "GLEIF",
    sourceUrl: `https://search.gleif.org/#/record/${lei}`,
    storable: entity.category !== "SOLE_PROPRIETOR",
  };
}

export async function searchGleif(
  query: string,
  limit: number,
  country: DirectoryCountry,
  fetcher: Fetcher = fetch,
): Promise<SourceCompany[]> {
  const params = new URLSearchParams({
    "filter[entity.legalName]": query,
    "page[size]": String(Math.min(limit, 25)),
  });
  if (country !== "ALL") params.set("filter[entity.legalAddress.country]", country);
  const json = await getJson<{ data?: RawGleif[] }>(fetcher, `${GLEIF_API}?${params}`, {
    Accept: "application/vnd.api+json",
  });
  return (json.data ?? []).flatMap((raw) => mapGleif(raw) ?? []);
}

// ---------------------------------------------------------------- SEC EDGAR

type SecTicker = { cik: number; ticker: string; title: string; search: string };

export type RawSecSubmissions = {
  name?: string;
  sic?: string;
  sicDescription?: string;
  website?: string;
  entityType?: string;
  category?: string;
  tickers?: string[];
  addresses?: {
    business?: { city?: string | null; stateOrCountry?: string | null; zipCode?: string | null };
  };
};

let secTickers: { list: SecTicker[]; expiresAt: number } | null = null;
const secDetails = new Map<number, { value: RawSecSubmissions | null; expiresAt: number }>();

/** Pour les tests. */
export function resetSecCache(): void {
  secTickers = null;
  secDetails.clear();
}

async function loadSecTickers(fetcher: Fetcher): Promise<SecTicker[]> {
  if (secTickers && secTickers.expiresAt > Date.now()) return secTickers.list;
  const json = await getJson<Record<string, { cik_str?: number; ticker?: string; title?: string }>>(
    fetcher,
    SEC_TICKERS,
    { Accept: "application/json", "User-Agent": secUserAgent() },
  );
  const seen = new Set<number>();
  const list: SecTicker[] = [];
  for (const row of Object.values(json)) {
    const cik = Number(row.cik_str);
    const title = row.title?.trim();
    if (!Number.isInteger(cik) || cik <= 0 || !title || seen.has(cik)) continue;
    seen.add(cik);
    list.push({ cik, ticker: row.ticker ?? "", title, search: normalizeCompanyName(title) });
  }
  secTickers = { list, expiresAt: Date.now() + SEC_TICKERS_TTL_MS };
  return list;
}

async function loadSecDetails(cik: number, fetcher: Fetcher): Promise<RawSecSubmissions | null> {
  const cached = secDetails.get(cik);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const padded = String(cik).padStart(10, "0");
  const value = await getJson<RawSecSubmissions>(fetcher, `${SEC_SUBMISSIONS}/CIK${padded}.json`, {
    Accept: "application/json",
    "User-Agent": secUserAgent(),
  }).catch(() => null);
  if (secDetails.size > 5000) secDetails.clear();
  secDetails.set(cik, { value, expiresAt: Date.now() + SEC_TICKERS_TTL_MS });
  return value;
}

function cleanWebsite(value: string | undefined): string | null {
  const clean = (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(clean) ? clean : null;
}

export function mapSec(ticker: SecTicker, details: RawSecSubmissions | null): SourceCompany {
  const business = details?.addresses?.business;
  const city = business?.city?.trim() ?? "";
  const state = business?.stateOrCountry?.trim() ?? "";
  // Les adresses hors USA ont un code pays SEC (ex. « X0 ») au lieu d'un État.
  const usState = /^[A-Z]{2}$/.test(state) ? state : "";
  const name = details?.name?.trim() || ticker.title;
  return {
    id: `SEC:${ticker.cik}`,
    name,
    domain: cleanWebsite(details?.website),
    industry: details?.sicDescription?.trim() || "—",
    industryCode: details?.sic ?? "",
    location: [city, usState].filter(Boolean).join(", ") || "—",
    city,
    postalCode: business?.zipCode?.trim() ?? "",
    region: usState,
    countryCode: "US",
    employees: 0,
    size: "—",
    category: ticker.ticker ? `Cotée (${ticker.ticker})` : "Société cotée",
    active: true,
    createdAt: null,
    source: "SEC",
    sourceUrl: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${ticker.cik}`,
    storable: true,
  };
}

export async function searchSec(
  query: string,
  limit: number,
  fetcher: Fetcher = fetch,
): Promise<SourceCompany[]> {
  const needle = normalizeCompanyName(query);
  if (needle.length < 2) return [];
  const upper = query.trim().toUpperCase();
  const list = await loadSecTickers(fetcher);
  const ranked = list
    .map((t) => {
      let score = -1;
      if (t.ticker === upper) score = 0;
      else if (t.search === needle) score = 1;
      else if (t.search.startsWith(`${needle} `) || t.search.startsWith(needle)) score = 2;
      else if (t.search.includes(` ${needle}`)) score = 3;
      return { t, score };
    })
    .filter((r) => r.score >= 0)
    .sort((a, b) => a.score - b.score || a.t.title.length - b.t.title.length)
    .slice(0, limit);
  return Promise.all(
    ranked.map(async ({ t }, index) =>
      mapSec(t, index < SEC_DETAILS_MAX ? await loadSecDetails(t.cik, fetcher) : null),
    ),
  );
}

// ---------------------------------------------------------------- toutes sources

export async function searchSources(
  query: string,
  country: DirectoryCountry,
  limit: number,
  fetcher: Fetcher = fetch,
): Promise<SourceCompany[]> {
  const tasks: Array<[string, Promise<SourceCompany[]>]> = [];
  if (country !== "US") tasks.push(["SIRENE", searchSirene(query, limit, fetcher)]);
  if (country !== "FR") tasks.push(["SEC", searchSec(query, limit, fetcher)]);
  tasks.push(["GLEIF", searchGleif(query, limit, country, fetcher)]);

  const settled = await Promise.allSettled(tasks.map(([, task]) => task));
  return settled.flatMap((result, index) => {
    if (result.status === "fulfilled") return result.value;
    const reason = result.reason instanceof Error ? result.reason.message : "inconnu";
    console.error(`[annuaire] Source ${tasks[index]?.[0]} indisponible (${reason}).`);
    return [];
  });
}
