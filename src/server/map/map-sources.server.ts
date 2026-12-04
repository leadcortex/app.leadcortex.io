// src/server/map/map-sources.server.ts
//
// Sources gratuites et sans clé utilisées par la Carte Lead :
// - Géocodage France : Géoplateforme IGN (Base Adresse Nationale), Licence Ouverte.
// - Géocodage hors France : Photon (données OpenStreetMap, ODbL).
// - Entreprises autour d'un point : API Recherche d'entreprises (SIRENE), Licence Ouverte.
// Aucune donnée Google Maps : ses conditions interdisent de la stocker ou de la reprendre.
// Les réponses sont gardées quelques minutes en mémoire pour ménager ces services.

import type { GeoPoint, MapPlace, NearbyInput } from "../../shared/domain/map";

type Fetcher = typeof fetch;

const BAN_API = "https://data.geopf.fr/geocodage/search";
const PHOTON_API = "https://photon.komoot.io/api/";
const NEAR_POINT_API = "https://recherche-entreprises.api.gouv.fr/near_point";
const TIMEOUT_MS = 6000;
const USER_AGENT = "LeadCortex/1.0 (carte)";

// ---------------------------------------------------------------- cache

class TtlCache<T> {
  private entries = new Map<string, { value: T; expires: number }>();
  constructor(
    private ttlMs: number,
    private max: number,
  ) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expires < Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.entries.size >= this.max) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expires: Date.now() + this.ttlMs });
  }
}

const geocodeCache = new TtlCache<GeoPoint | null>(24 * 60 * 60 * 1000, 5000);
const nearbyCache = new TtlCache<MapPlace[]>(10 * 60 * 1000, 500);

async function getJson<T>(fetcher: Fetcher, url: string): Promise<T> {
  const response = await fetcher(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

// ---------------------------------------------------------------- géocodage

type GeoJsonPoints = {
  features?: Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: Record<string, unknown>;
  }>;
};

const FOREIGN_HINT =
  /\b(usa|u\.s\.|united states|[eé]tats-unis|uk|united kingdom|royaume-uni|germany|allemagne|deutschland|spain|espagne|italy|italie|belgique|belgium|suisse|switzerland|canada|qu[eé]bec|maroc|tunisie|alg[eé]rie|portugal|netherlands|pays-bas|london|londres|new york|california|texas|florida)\b/i;

/** Vrai si le lieu a l'air d'être en France (code postal, « France », ou rien d'étranger). */
export function looksFrench(place: string): boolean {
  if (/\bfrance\b/i.test(place) || /\b\d{5}\b/.test(place)) return true;
  return !FOREIGN_HINT.test(place);
}

function validPoint(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
}

export async function geocodeBan(
  place: string,
  fetcher: Fetcher = fetch,
): Promise<GeoPoint | null> {
  const params = new URLSearchParams({ q: place, limit: "1" });
  const json = await getJson<GeoJsonPoints>(fetcher, `${BAN_API}?${params}`);
  const feature = json.features?.[0];
  const [lon, lat] = feature?.geometry?.coordinates ?? [];
  const score = Number(feature?.properties?.score ?? 0);
  if (!validPoint(lat, lon) || score < 0.45) return null;
  const label = String(feature?.properties?.label ?? place);
  return { lat, lon: lon as number, label };
}

export async function geocodePhoton(
  place: string,
  fetcher: Fetcher = fetch,
): Promise<GeoPoint | null> {
  const params = new URLSearchParams({ q: place, limit: "1", lang: "fr" });
  const json = await getJson<GeoJsonPoints>(fetcher, `${PHOTON_API}?${params}`);
  const feature = json.features?.[0];
  const [lon, lat] = feature?.geometry?.coordinates ?? [];
  if (!validPoint(lat, lon)) return null;
  const p = feature?.properties ?? {};
  const label = [p.name, p.city, p.country]
    .filter((part, i, all): part is string => typeof part === "string" && all.indexOf(part) === i)
    .join(", ");
  return { lat, lon: lon as number, label: label || place };
}

/** Coordonnées d'un lieu écrit à la main (« Lyon », « 12 rue X, 75002 Paris », « Austin, TX »). */
export async function geocode(place: string, fetcher: Fetcher = fetch): Promise<GeoPoint | null> {
  const key = place.trim().toLowerCase();
  const cached = geocodeCache.get(key);
  if (cached !== undefined) return cached;

  const order = looksFrench(place) ? [geocodeBan, geocodePhoton] : [geocodePhoton, geocodeBan];
  let point: GeoPoint | null = null;
  let failed = false;
  for (const source of order) {
    try {
      point = await source(place, fetcher);
      if (point) break;
    } catch {
      failed = true;
    }
  }
  // Une panne n'est pas mise en cache : on réessaiera plus tard.
  if (point || !failed) geocodeCache.set(key, point);
  return point;
}

// ---------------------------------------------------------------- entreprises autour d'un point

const TRANCHES: Record<string, string> = {
  "00": "0 salarié",
  "01": "1-2",
  "02": "3-5",
  "03": "6-9",
  "11": "10-19",
  "12": "20-49",
  "21": "50-99",
  "22": "100-199",
  "31": "200-249",
  "32": "250-499",
  "41": "500-999",
  "42": "1 000-1 999",
  "51": "2 000-4 999",
  "52": "5 000-9 999",
  "53": "10 000+",
};

const CATEGORIES: Record<string, string> = {
  PME: "PME",
  ETI: "ETI",
  GE: "Grande entreprise",
};

type RawEtablissement = {
  siret?: string;
  adresse?: string | null;
  code_postal?: string | null;
  libelle_commune?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  activite_principale?: string | null;
  libelle_activite_principale?: string | null;
  statut_diffusion_etablissement?: string | null;
  etat_administratif?: string | null;
};

export type RawNearPoint = {
  siren?: string;
  nom_complet?: string;
  nom_raison_sociale?: string | null;
  nature_juridique?: string | null;
  activite_principale?: string | null;
  libelle_activite_principale?: string | null;
  section_activite_principale?: string | null;
  tranche_effectif_salarie?: string | null;
  categorie_entreprise?: string | null;
  etat_administratif?: string | null;
  date_creation?: string | null;
  statut_diffusion?: string | null;
  complements?: { est_entrepreneur_individuel?: boolean | null } | null;
  siege?: RawEtablissement | null;
  matching_etablissements?: RawEtablissement[] | null;
  dirigeants?: Array<{
    nom?: string | null;
    prenoms?: string | null;
    qualite?: string | null;
    type_dirigeant?: string | null;
  }> | null;
};

const num = (value: unknown): number =>
  typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : NaN;

const titleCase = (text: string) =>
  text
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());

/** Premier dirigeant personne physique (les commissaires aux comptes ne dirigent pas). */
function directorOf(raw: RawNearPoint): MapPlace["director"] {
  for (const d of raw.dirigeants ?? []) {
    const first = d.prenoms?.trim().split(/[\s,]+/)[0] ?? "";
    const last = d.nom?.replace(/\(.*\)/, "").trim() ?? "";
    const role = d.qualite?.trim() ?? "";
    if (d.type_dirigeant !== "personne physique" || !first || !last) continue;
    if (/commissaire/i.test(role) || /NON.?DIFFUSIBLE/i.test(first + last)) continue;
    return { name: titleCase(`${first} ${last}`).slice(0, 200), role: role.slice(0, 200) };
  }
  return undefined;
}

/**
 * Fiche affichable sur la carte, ou null. Écarte les entrepreneurs individuels
 * et les fiches en diffusion partielle (la personne a demandé que son adresse
 * ne soit pas publiée) : ce sont des personnes, pas des entreprises à démarcher.
 */
export function mapNearPoint(
  raw: RawNearPoint,
  labels: Record<string, string> = {},
): MapPlace | null {
  const siren = raw.siren?.trim();
  const name = (raw.nom_complet ?? raw.nom_raison_sociale ?? "").trim();
  if (!siren || !/^\d{9}$/.test(siren) || !name) return null;
  if (raw.etat_administratif === "C") return null;
  if (raw.statut_diffusion === "P" || raw.nature_juridique === "1000") return null;
  if (raw.complements?.est_entrepreneur_individuel === true) return null;

  const site =
    (raw.matching_etablissements ?? []).find(
      (e) => e.etat_administratif !== "F" && e.statut_diffusion_etablissement !== "P",
    ) ?? raw.siege;
  if (!site || site.statut_diffusion_etablissement === "P") return null;
  const lat = num(site.latitude);
  const lon = num(site.longitude);
  if (!validPoint(lat, lon)) return null;

  const code = site.activite_principale ?? raw.activite_principale ?? "";
  const industry =
    site.libelle_activite_principale ??
    raw.libelle_activite_principale ??
    labels[code] ??
    (code || "Activité non précisée");

  const director = directorOf(raw);
  return {
    ...(director ? { director } : {}),
    id: `sirene:${site.siret ?? siren}`,
    siren,
    name,
    lat,
    lon,
    address: (site.adresse ?? "").trim(),
    city: (site.libelle_commune ?? "").trim(),
    postalCode: (site.code_postal ?? "").trim(),
    industry,
    industryCode: code,
    section: raw.section_activite_principale ?? "",
    size: TRANCHES[raw.tranche_effectif_salarie ?? ""] ?? "Effectif non précisé",
    category: CATEGORIES[raw.categorie_entreprise ?? ""] ?? "",
    createdAt: raw.date_creation ?? null,
    sourceUrl: `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`,
  };
}

export async function searchNearby(
  input: NearbyInput,
  fetcher: Fetcher = fetch,
): Promise<MapPlace[]> {
  const params = new URLSearchParams({
    lat: input.lat.toFixed(5),
    long: input.lon.toFixed(5),
    radius: String(Math.round(input.radiusKm * 10) / 10),
    per_page: "25",
    page: String(input.page),
  });
  if (input.naf) params.set("activite_principale", input.naf);
  else if (input.section) params.set("section_activite_principale", input.section);

  const url = `${NEAR_POINT_API}?${params}`;
  const cached = nearbyCache.get(url);
  if (cached) return cached;

  const json = await getJson<{ results?: RawNearPoint[] }>(fetcher, url);
  const places = (json.results ?? []).flatMap((raw) => mapNearPoint(raw) ?? []);
  nearbyCache.set(url, places);
  return places;
}
