// frontend/lib/map/map-labels.ts
// Carte Lead : quels noms de lieux afficher selon le zoom, et dans quelle langue.

/** Un seul nom par lieu : français, sinon écriture latine, sinon le nom local. */
export const FRENCH_NAME = ["coalesce", ["get", "name:fr"], ["get", "name:latin"], ["get", "name"]];

/** En dessous de ce zoom (vue monde), seuls les continents sont nommés. */
export const CONTINENT_MAX_ZOOM = 2.5;

export const CONTINENTS: { name: string; lon: number; lat: number }[] = [
  { name: "Europe", lon: 15, lat: 51 },
  { name: "Afrique", lon: 19, lat: 6 },
  { name: "Asie", lon: 90, lat: 45 },
  { name: "Amérique du Nord", lon: -101, lat: 47 },
  { name: "Amérique du Sud", lon: -60, lat: -14 },
  { name: "Océanie", lon: 135, lat: -24 },
  { name: "Antarctique", lon: 20, lat: -80 },
];

export type LabelRule = {
  id: string;
  /** Valeurs de `class` dans la couche `place` des tuiles OpenMapTiles. */
  classes: string[];
  /** true : la règle des micro-États (les autres règles de pays les ignorent). */
  micro?: boolean;
  /** Importance (`rank` : 1 = le plus important), bornes comprises. */
  ranks: [number, number];
  minzoom: number;
  maxzoom: number;
  size: number;
};

const ANY: [number, number] = [0, 99];

// Les tuiles leur donnent la même importance qu'aux Pays-Bas : on les retarde à la main.
export const MICRO_STATES = [
  "Andorre",
  "Cité du Vatican",
  "Gibraltar",
  "Liechtenstein",
  "Monaco",
  "Saint-Marin",
];

// Du plus important au moins important.
export const LABEL_RULES: LabelRule[] = [
  { id: "country-1", classes: ["country"], ranks: [0, 1], minzoom: 2.5, maxzoom: 8, size: 14 },
  { id: "country-2", classes: ["country"], ranks: [2, 2], minzoom: 4, maxzoom: 8, size: 13 },
  { id: "country-3", classes: ["country"], ranks: [3, 3], minzoom: 5, maxzoom: 8, size: 12 },
  { id: "country-4", classes: ["country"], ranks: [4, 99], minzoom: 6, maxzoom: 9, size: 12 },
  {
    id: "micro",
    classes: ["country"],
    micro: true,
    ranks: ANY,
    minzoom: 7.5,
    maxzoom: 11,
    size: 12,
  },
  { id: "city-1", classes: ["city"], ranks: [0, 3], minzoom: 5, maxzoom: 15, size: 14 },
  { id: "city-2", classes: ["city"], ranks: [4, 6], minzoom: 6.5, maxzoom: 15, size: 13 },
  { id: "city-3", classes: ["city"], ranks: [7, 99], minzoom: 8, maxzoom: 15, size: 13 },
  { id: "town", classes: ["town"], ranks: ANY, minzoom: 9.5, maxzoom: 16, size: 12 },
  { id: "village", classes: ["village"], ranks: ANY, minzoom: 11.5, maxzoom: 22, size: 12 },
  {
    id: "district",
    classes: ["suburb", "quarter", "neighbourhood", "hamlet"],
    ranks: ANY,
    minzoom: 13,
    maxzoom: 22,
    size: 11,
  },
];

/** Zoom à partir duquel un lieu est nommé (null : jamais). */
export function labelMinZoom(placeClass: string, rank = 99, nameFr = ""): number | null {
  const micro = placeClass === "country" && MICRO_STATES.includes(nameFr);
  const rule = LABEL_RULES.find(
    (r) =>
      r.classes.includes(placeClass) &&
      Boolean(r.micro) === micro &&
      rank >= r.ranks[0] &&
      rank <= r.ranks[1],
  );
  return rule?.minzoom ?? null;
}

/** La même règle, écrite en filtre MapLibre. */
export function labelFilter({ classes, ranks, micro }: LabelRule) {
  const rank = ["coalesce", ["get", "rank"], 99];
  const isMicro = ["in", ["coalesce", ["get", "name:fr"], ""], ["literal", MICRO_STATES]];
  return [
    "all",
    ...(classes.includes("country") ? [micro ? isMicro : ["!", isMicro]] : []),
    ["in", ["get", "class"], ["literal", classes]],
    [">=", rank, ranks[0]],
    ["<=", rank, ranks[1]],
  ];
}
