// frontend/lib/map/lead-map-data.ts
// Données de la Carte Lead : entreprises françaises autour d'un point, via l'API
// publique « Recherche d'entreprises » (SIRENE + RNE, licence ouverte, usage
// commercial autorisé). Rien n'est stocké : on affiche à la demande.

const API_BASE = "https://recherche-entreprises.api.gouv.fr";

export type LeadMapPoint = {
  id: string;
  siren: string;
  name: string;
  lat: number;
  lng: number;
  kind: "mine" | "suggestion";
  section: string;
  activity: string;
  address: string;
  city: string;
  employees: string;
  category: string;
  createdAt: string | null;
  leaders: string[];
  sourceUrl: string;
};

/** Secteurs proposés sur la carte, reliés aux sections de la nomenclature NAF. */
export const MAP_SECTORS: { key: string; label: string; section: string | null }[] = [
  { key: "all", label: "Tous", section: null },
  { key: "tech", label: "Tech / IT", section: "J" },
  { key: "finance", label: "Finance", section: "K" },
  { key: "sante", label: "Santé", section: "Q" },
  { key: "industrie", label: "Industrie", section: "C" },
  { key: "commerce", label: "Commerce", section: "G" },
  { key: "conseil", label: "Conseil", section: "M" },
  { key: "btp", label: "BTP", section: "F" },
];

/** Secteur choisi à l'inscription (onboarding) → secteur de la carte. */
export function sectorKeyFromProfile(sector: string | null | undefined): string {
  const found = MAP_SECTORS.find((s) => s.label === sector);
  return found?.key ?? "all";
}

const SECTION_LABELS: Record<string, string> = {
  A: "Agriculture",
  B: "Industries extractives",
  C: "Industrie manufacturière",
  D: "Énergie",
  E: "Eau et déchets",
  F: "Construction",
  G: "Commerce",
  H: "Transports",
  I: "Hébergement et restauration",
  J: "Information et communication",
  K: "Finance et assurance",
  L: "Immobilier",
  M: "Conseil, sciences et technique",
  N: "Services administratifs",
  O: "Administration publique",
  P: "Enseignement",
  Q: "Santé et action sociale",
  R: "Arts et loisirs",
  S: "Autres services",
  T: "Ménages employeurs",
  U: "Organisations extraterritoriales",
};

const TRANCHES: Record<string, string> = {
  "00": "0 salarié",
  "01": "1-2 salariés",
  "02": "3-5 salariés",
  "03": "6-9 salariés",
  "11": "10-19 salariés",
  "12": "20-49 salariés",
  "21": "50-99 salariés",
  "22": "100-199 salariés",
  "31": "200-249 salariés",
  "32": "250-499 salariés",
  "41": "500-999 salariés",
  "42": "1 000-1 999 salariés",
  "51": "2 000-4 999 salariés",
  "52": "5 000-9 999 salariés",
  "53": "10 000 salariés et plus",
};

const CATEGORIES: Record<string, string> = {
  PME: "PME",
  ETI: "ETI",
  GE: "Grande entreprise",
};

type RawLeader = {
  nom?: string | null;
  prenoms?: string | null;
  denomination?: string | null;
  qualite?: string | null;
};

type RawEtablissement = {
  siret?: string;
  adresse?: string;
  libelle_commune?: string;
  latitude?: string | null;
  longitude?: string | null;
  activite_principale?: string;
  etat_administratif?: string;
};

export type RawCompany = {
  siren?: string;
  nom_complet?: string;
  section_activite_principale?: string | null;
  activite_principale?: string | null;
  tranche_effectif_salarie?: string | null;
  categorie_entreprise?: string | null;
  date_creation?: string | null;
  etat_administratif?: string;
  statut_diffusion?: string;
  opposition_diffusion_commerciale?: boolean | null;
  dirigeants?: RawLeader[];
  siege?: RawEtablissement;
  matching_etablissements?: RawEtablissement[];
};

function titleCase(value: string): string {
  return value.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());
}

function leaderLabel(l: RawLeader): string | null {
  const who = l.denomination?.trim()
    ? l.denomination.trim()
    : [l.prenoms?.split(" ")[0], l.nom].filter(Boolean).join(" ").trim();
  if (!who) return null;
  return l.qualite ? `${titleCase(who)} · ${l.qualite}` : titleCase(who);
}

/**
 * Transforme une entreprise de l'API en point de carte, ou null si elle ne doit
 * pas apparaître : fermée, sans coordonnées, en diffusion restreinte, ou opposée
 * à la prospection commerciale (case cochée par l'entreprise auprès de l'INSEE).
 */
export function toMapPoint(raw: RawCompany, kind: LeadMapPoint["kind"]): LeadMapPoint | null {
  if (!raw.siren || raw.etat_administratif !== "A") return null;
  if (raw.statut_diffusion && raw.statut_diffusion !== "O") return null;
  if (raw.opposition_diffusion_commerciale === true) return null;

  const etab =
    raw.matching_etablissements?.find((e) => e.etat_administratif !== "F" && e.latitude) ??
    raw.siege;
  const lat = Number(etab?.latitude);
  const lng = Number(etab?.longitude);
  if (
    !etab ||
    !etab.latitude ||
    !etab.longitude ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return null;
  }

  const section = raw.section_activite_principale ?? "";
  return {
    id: etab.siret ?? raw.siren,
    siren: raw.siren,
    name: raw.nom_complet ? titleCase(raw.nom_complet) : raw.siren,
    lat,
    lng,
    kind,
    section,
    activity: SECTION_LABELS[section] ?? raw.activite_principale ?? "Activité non renseignée",
    address: etab.adresse ? titleCase(etab.adresse) : "",
    city: etab.libelle_commune ? titleCase(etab.libelle_commune) : "",
    employees: TRANCHES[raw.tranche_effectif_salarie ?? ""] ?? "Effectif non renseigné",
    category: CATEGORIES[raw.categorie_entreprise ?? ""] ?? "",
    createdAt: raw.date_creation ?? null,
    leaders: (raw.dirigeants ?? []).flatMap((l) => leaderLabel(l) ?? []).slice(0, 4),
    sourceUrl: `https://annuaire-entreprises.data.gouv.fr/entreprise/${raw.siren}`,
  };
}

/** Rayon de recherche (km) qui couvre à peu près la zone visible, borné par l'API. */
export function searchRadiusKm(zoom: number): number {
  const km = 20000 / 2 ** zoom;
  return Math.min(50, Math.max(0.5, Math.round(km * 10) / 10));
}

/** Entreprises actives autour d'un point (France uniquement). */
export async function fetchCompaniesNear(
  center: { lat: number; lng: number },
  radiusKm: number,
  section: string | null,
  signal?: AbortSignal,
): Promise<LeadMapPoint[]> {
  const params = new URLSearchParams({
    lat: center.lat.toFixed(5),
    long: center.lng.toFixed(5),
    radius: String(radiusKm),
    per_page: "25",
    limite_matching_etablissements: "1",
  });
  if (section) params.set("section_activite_principale", section);
  // Beaucoup de résultats sont écartés (diffusion restreinte, refus de prospection) :
  // on lit 3 pages à la fois pour garder assez de points (l'API tolère 7 appels/s).
  const pages = await Promise.all(
    [1, 2, 3].map(async (page) => {
      const query = new URLSearchParams(params);
      query.set("page", String(page));
      const res = await fetch(`${API_BASE}/near_point?${query}`, {
        headers: { Accept: "application/json" },
        signal,
      });
      if (!res.ok) throw new Error(`Recherche d'entreprises : HTTP ${res.status}`);
      return ((await res.json()) as { results?: RawCompany[] }).results ?? [];
    }),
  );
  const seen = new Set<string>();
  return pages.flat().flatMap((r) => {
    const p = toMapPoint(r, "suggestion");
    if (!p || seen.has(p.id)) return [];
    seen.add(p.id);
    return [p];
  });
}

const locateCache = new Map<string, LeadMapPoint | null>();

/** Place une de « mes entreprises » sur la carte en la retrouvant par son nom. */
export async function locateCompany(name: string): Promise<LeadMapPoint | null> {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  if (locateCache.has(key)) return locateCache.get(key) ?? null;
  const params = new URLSearchParams({ q: name, per_page: "1", etat_administratif: "A" });
  try {
    const res = await fetch(`${API_BASE}/search?${params}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: RawCompany[] };
    const point = json.results?.[0] ? toMapPoint(json.results[0], "mine") : null;
    locateCache.set(key, point);
    return point;
  } catch {
    return null;
  }
}

/** Distance approximative en km entre deux points (formule de haversine). */
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Cercle (polygone GeoJSON) qui dessine la zone de recherche sur la carte. */
export function circlePolygon(center: { lat: number; lng: number }, radiusKm: number, steps = 64) {
  const coords: [number, number][] = [];
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    coords.push([center.lng + dLng * Math.cos(t), center.lat + dLat * Math.sin(t)]);
  }
  return {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "Polygon" as const, coordinates: [coords] },
  };
}
