// frontend/lib/map/map-points.ts
// Carte Lead : points affichés, couleurs, cache local des coordonnées.

import type { Company, Lead } from "@/lib/data/mock-data";
import type { GeoPoint, MapPlace } from "@shared/domain/map";

export type PointKind = "prospect" | "company" | "suggestion" | "ai";

export const KIND_COLORS: Record<PointKind, string> = {
  prospect: "#2f6bff",
  company: "#7a4cf0",
  suggestion: "#f0a020",
  ai: "#1f63de",
};

export const KIND_LABELS: Record<PointKind, string> = {
  prospect: "Prospects",
  company: "Entreprises",
  suggestion: "Suggestions",
  ai: "Trouvées par l'IA",
};

export const KIND_SINGULAR: Record<PointKind, string> = {
  prospect: "Prospect",
  company: "Entreprise",
  suggestion: "Suggestion",
  ai: "Trouvée par l'IA",
};

export type MapPoint = {
  id: string;
  kind: PointKind;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  lead?: Lead;
  company?: Company;
  place?: MapPlace;
  /** Lieu tel qu'il est écrit sur la fiche (pour les prospects et entreprises). */
  location?: string;
};

const CACHE_KEY = "leadcortex-geo-v1";
const CACHE_MAX = 2000;

type GeoCache = Record<string, GeoPoint | null>;

export function placeKey(location: string): string {
  return location.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Lieu exploitable (« — », « Remote », vide : non). */
export function usableLocation(location: string | undefined | null): string | null {
  const value = (location ?? "").trim();
  if (
    value.length < 2 ||
    value === "—" ||
    /^(remote|t[eé]l[eé]travail|n\/a|inconnu)$/i.test(value)
  ) {
    return null;
  }
  return value;
}

export function readGeoCache(): GeoCache {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object" ? (parsed as GeoCache) : {};
  } catch {
    return {};
  }
}

export function writeGeoCache(cache: GeoCache): void {
  try {
    const entries = Object.entries(cache);
    const trimmed =
      entries.length > CACHE_MAX ? entries.slice(entries.length - CACHE_MAX) : entries;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {
    // Stockage plein ou bloqué : la carte marche sans cache.
  }
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Décale légèrement (≈ 150 à 400 m) les fiches d'une même ville pour qu'elles ne
 * soient pas toutes sur le même pixel. Toujours le même décalage pour une fiche.
 */
export function spread(point: { lat: number; lon: number }, id: string) {
  const h = hash(id);
  const angle = ((h % 360) * Math.PI) / 180;
  const distKm = 0.15 + ((h >>> 9) % 250) / 1000;
  const dLat = (distKm / 111) * Math.cos(angle);
  const dLon =
    (distKm / (111 * Math.max(0.2, Math.cos((point.lat * Math.PI) / 180)))) * Math.sin(angle);
  return { lat: point.lat + dLat, lon: point.lon + dLon };
}

export function buildOwnPoints(leads: Lead[], companies: Company[], cache: GeoCache): MapPoint[] {
  const points: MapPoint[] = [];
  for (const company of companies) {
    const location = usableLocation(company.location);
    const geo = location ? cache[placeKey(location)] : null;
    if (!location || !geo) continue;
    points.push({
      id: `company:${company.id}`,
      kind: "company",
      name: company.name,
      subtitle: [company.industry, location].filter((v) => v && v !== "—").join(" · "),
      ...spread(geo, company.id),
      company,
      location,
    });
  }
  for (const lead of leads) {
    const location = usableLocation(lead.location);
    const geo = location ? cache[placeKey(location)] : null;
    if (!location || !geo) continue;
    points.push({
      id: `prospect:${lead.id}`,
      kind: "prospect",
      name: lead.name,
      subtitle: [lead.title, lead.company].filter(Boolean).join(" · "),
      ...spread(geo, lead.id),
      lead,
      location,
    });
  }
  return points;
}

export function placeToPoint(place: MapPlace, kind: "suggestion" | "ai"): MapPoint {
  return {
    id: place.id,
    kind,
    name: place.name,
    subtitle: [place.industry, place.city].filter(Boolean).join(" · "),
    lat: place.lat,
    lon: place.lon,
    place,
  };
}

/** Lieux à géocoder (pas encore dans le cache). */
export function missingLocations(leads: Lead[], companies: Company[], cache: GeoCache): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...companies.map((c) => c.location), ...leads.map((l) => l.location)]) {
    const location = usableLocation(raw);
    if (!location) continue;
    const key = placeKey(location);
    if (key in cache || seen.has(key)) continue;
    seen.add(key);
    out.push(location.slice(0, 160));
  }
  return out;
}

/** Polygone d'un cercle (pour dessiner une zone de recherche). */
export function circlePolygon(center: { lat: number; lon: number }, radiusKm: number, steps = 64) {
  const coords: [number, number][] = [];
  const latR = radiusKm / 110.574;
  const lonR = radiusKm / (111.32 * Math.max(0.05, Math.cos((center.lat * Math.PI) / 180)));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    coords.push([center.lon + lonR * Math.cos(t), center.lat + latR * Math.sin(t)]);
  }
  return coords;
}

/** Rayon de recherche (km) qui couvre à peu près la carte affichée. */
export function radiusForZoom(zoom: number): number {
  const km = 20000 / 2 ** zoom;
  return Math.min(50, Math.max(1, Math.round(km * 10) / 10));
}

export function googleMapsUrl(name: string, address: string): string {
  const query = [name, address].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
