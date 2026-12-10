// src/shared/domain/map.ts
//
// Carte Lead : types et règles partagés entre le serveur et l'interface.
// Les entreprises suggérées viennent de l'API Recherche d'entreprises (SIRENE,
// Licence Ouverte). Rien n'est enregistré : elles sont affichées à la demande.

import { z } from "zod";

/** Sections NAF (le niveau le plus large) : ce qu'on propose comme « secteur ciblé ». */
export const NAF_SECTIONS = {
  A: "Agriculture et pêche",
  B: "Industries extractives",
  C: "Industrie",
  D: "Énergie",
  E: "Eau et déchets",
  F: "Construction et BTP",
  G: "Commerce",
  H: "Transport et logistique",
  I: "Hôtels et restaurants",
  J: "Informatique et communication",
  K: "Finance et assurance",
  L: "Immobilier",
  M: "Conseil, juridique, ingénierie",
  N: "Services aux entreprises",
  O: "Administration publique",
  P: "Enseignement",
  Q: "Santé et social",
  R: "Arts, sport et loisirs",
  S: "Autres services",
} as const;

export type NafSection = keyof typeof NAF_SECTIONS;
export const NAF_SECTION_KEYS = Object.keys(NAF_SECTIONS) as NafSection[];

/** Mots-clés → section NAF, pour deviner un secteur à partir d'un texte libre. */
const SECTION_KEYWORDS: ReadonlyArray<[NafSection, RegExp]> = [
  [
    "J",
    /informati|logiciel|saas|software|\bweb\b|digital|num[eé]rique|d[eé]velopp|tech|\bit\b|t[eé]l[eé]com|m[eé]dia|editeur|éditeur/,
  ],
  ["I", /restau|h[oô]tel|caf[eé]|\bbar\b|traiteur|boulang|food|h[eé]bergement/],
  [
    "F",
    /btp|b[aâ]timent|construct|r[eé]novation|plomb|[eé]lectricien|ma[cç]on|menuis|couvreur|artisan/,
  ],
  ["G", /commerce|boutique|magasin|retail|e-?commerce|vente|grossiste|n[eé]goce|distribution/],
  ["H", /transport|logisti|livraison|fret|taxi|vtc|entrep[oô]t/],
  ["K", /banque|assurance|financ|cr[eé]dit|courtier|fintech|invest/],
  ["L", /immobili|agence immo|foncier|syndic/],
  [
    "M",
    /conseil|consult|avocat|juridique|expert[- ]comptable|comptab|architect|ing[eé]ni|marketing|agence|publicit|communication|design|\bpub\b/,
  ],
  [
    "N",
    /nettoyage|s[eé]curit[eé]|int[eé]rim|recrutement|location|services aux entreprises|call ?center/,
  ],
  ["Q", /sant[eé]|m[eé]dic|clinique|pharma|dentist|infirmi|kin[eé]|social|ehpad/],
  ["P", /formation|[eé]cole|enseign|universit|coach|[eé]ducation/],
  ["C", /industri|usine|fabricat|manufactur|production|m[eé]tallurg|plasturg|agroalimentaire/],
  ["R", /sport|loisir|culture|spectacle|art\b|artiste|salle de/],
  ["A", /agricol|agricult|ferme|viticult|vigne|p[eê]che|[eé]levage/],
  ["D", /[eé]nergie|solaire|photovolta|[eé]olien|[eé]lectricit[eé]/],
  ["E", /d[eé]chet|recyclage|eau\b|assainissement/],
  ["S", /coiff|beaut[eé]|esth[eé]tique|pressing|r[eé]paration|association/],
];

function normalize(text: string): string {
  return text.toLowerCase().normalize("NFC");
}

/** Section NAF la plus probable pour un texte libre (secteur, cible...), sinon null. */
export function guessNafSection(text: string | null | undefined): NafSection | null {
  if (!text) return null;
  const value = normalize(text);
  for (const [section, pattern] of SECTION_KEYWORDS) if (pattern.test(value)) return section;
  return null;
}

/** Lieux cités dans une demande : « agences web à Lyon et Grenoble » → [Lyon, Grenoble]. */
export function extractPlaces(instruction: string): string[] {
  const match =
    instruction.match(/(?:^|\s)(?:(?:à|vers)\s+|autour d(?:e\s+|')|pr[eè]s d(?:e\s+|'))(.+)$/i) ??
    instruction.match(/(?:^|\s)(?:dans|sur|near|in|around)\s+(.+)$/i);
  if (!match?.[1]) return trailingPlaces(instruction);
  return match[1]
    .split(/\s*(?:,|;|\bet\b|\bou\b|\band\b|\+)\s*/i)
    .map((part) =>
      part
        .replace(/^(?:(?:à|a)\s+|autour d(?:e\s+|')|pr[eè]s d(?:e\s+|'))/i, "")
        .replace(/[.!?]+$/, "")
        .trim(),
    )
    .filter((part) => part.length >= 2 && part.length <= 80)
    .slice(0, MAX_ZONES);
}

/**
 * Sans préposition : villes en fin de phrase, en majuscule initiale
 * (« restauration Lyon », « boulangeries Paris 11 », « agences web Lyon Villeurbanne »).
 * Le premier mot n'est jamais un lieu. shortcut: une ville en minuscules n'est pas lue.
 */
function trailingPlaces(instruction: string): string[] {
  const words = instruction
    .replace(/[.!?,;]+$/, "")
    .split(/\s+/)
    .filter(Boolean);
  // Un sigle (CSV, IA) n'est pas une ville.
  const isPlace = (w: string) =>
    /^(?:\p{Lu}[\p{L}'’-]*|\d{1,5})$/u.test(w) && !/^\p{Lu}{2,}$/u.test(w);
  let start = words.length;
  while (start > 1 && isPlace(words[start - 1]!)) start--;
  const tail = words.slice(start);
  // « du Mans », « pour Lyon » : une tournure que seule l'IA sait lire.
  if (/^(?:du|des|de|d'|au|aux|en|pour|avec|sans|par)$/i.test(words[start - 1] ?? "")) return [];
  if (!tail.some((w) => /^\p{Lu}/u.test(w))) return [];
  const places: string[] = [];
  let pending = "";
  for (const word of tail) {
    if (/^\d/.test(word) && places.length) places[places.length - 1] += ` ${word}`;
    else if (/^(?:Le|La|Les|Saint|Sainte)$/.test(word)) pending = `${pending} ${word}`.trim();
    else {
      places.push(`${pending} ${word}`.trim());
      pending = "";
    }
  }
  if (pending) places.push(pending);
  return places.filter((p) => p.length >= 2 && p.length <= 80).slice(0, MAX_ZONES);
}

export const MAX_ZONES = 4;

export type GeoPoint = { lat: number; lon: number; label: string };

/** Une entreprise sur la carte (suggestion ou résultat de recherche IA). */
export type MapPlace = {
  id: string;
  siren: string;
  name: string;
  lat: number;
  lon: number;
  address: string;
  city: string;
  postalCode: string;
  industry: string;
  industryCode: string;
  section: string;
  size: string;
  category: string;
  createdAt: string | null;
  sourceUrl: string;
  /** Premier dirigeant publié au registre, s'il y en a un. */
  director?: { name: string; role: string };
};

export type MapZone = GeoPoint & { radiusKm: number };

export type MapSearchPlan = {
  zones: MapZone[];
  section: NafSection | null;
  naf: string | null;
  summary: string;
  usedAi: boolean;
};

export type MapContext = { section: NafSection | null; target: string };

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const nafCode = z.string().regex(/^\d{2}\.\d{2}[A-Z]$/);

export const geocodeSchema = z.strictObject({
  places: z.array(z.string().trim().min(2).max(160)).min(1).max(25),
});

export const nearbySchema = z.strictObject({
  lat: latitude,
  lon: longitude,
  radiusKm: z.number().min(0.2).max(50),
  section: z
    .enum(NAF_SECTION_KEYS as [NafSection, ...NafSection[]])
    .nullable()
    .default(null),
  naf: nafCode.nullable().default(null),
  page: z.number().int().min(1).max(5).default(1),
});
export type NearbyInput = z.output<typeof nearbySchema>;

export const planSchema = z.strictObject({
  instruction: z.string().trim().min(3).max(300),
  /** Centre de la carte, pour les demandes sans lieu (« ici », « autour »). */
  center: z.strictObject({ lat: latitude, lon: longitude }).nullable().default(null),
});
export type PlanInput = z.output<typeof planSchema>;

/** Réponse attendue de l'IA quand elle prépare une recherche sur la carte. */
export const aiPlanSchema = z.object({
  zones: z
    .array(z.object({ place: z.string().min(2).max(120), radiusKm: z.number().min(0.5).max(50) }))
    .max(MAX_ZONES),
  section: z.string().length(1).nullable().optional(),
  naf: z.string().nullable().optional(),
  summary: z.string().max(300).optional(),
});

export function isNafSection(value: unknown): value is NafSection {
  return typeof value === "string" && value in NAF_SECTIONS;
}

export function isNafCode(value: unknown): value is string {
  return typeof value === "string" && nafCode.safeParse(value).success;
}

/** Distance en km entre deux points (formule de haversine). */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
