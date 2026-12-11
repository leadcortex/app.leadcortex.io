// src/server/why-now/why-now-sources.server.ts
//
// Sources publiques, gratuites et sans clé (Licence Ouverte) :
// - API Recherche d'entreprises (SIRENE + RNE) : recherche-entreprises.api.gouv.fr
// - BODACC, annonces commerciales : bodacc-datadila.opendatasoft.com
// Hôtes en dur, réponses bornées et validées, cache en mémoire et cadence par
// hôte pour rester sous les limites des services. Aucune donnée de personne
// physique n'est reprise (ni dirigeants, ni adresse, ni texte libre des annonces).

import { z } from "zod";

import type {
  CompanySignals,
  SignalKind,
  SirenCandidate,
  WhyNowSignal,
} from "../../shared/domain/why-now";

type Fetcher = typeof fetch;

const SEARCH_API = "https://recherche-entreprises.api.gouv.fr/search";
const BODACC_API =
  "https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records";
const TIMEOUT_MS = 8000;
const MAX_BYTES = 512 * 1024;
const USER_AGENT = "Sonavit/1.0 (signaux)";
// Recherche d'entreprises renvoie 429 dès ~2 appels/s (mesuré) : un appel par seconde et par hôte.
const MIN_GAP_MS = 1100;
const MAX_WAIT_MS = 8000;
const MAX_RETRY_AFTER_S = 5;
const SIGNAL_WINDOW_MONTHS = 24;

export class SourceBusy extends Error {}
export class SourceFailed extends Error {}

// ---------------------------------------------------------------- cache et cadence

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

const searchCache = new TtlCache<SirenCandidate[]>(24 * 60 * 60 * 1000, 2000);
const signalsCache = new TtlCache<CompanySignals>(6 * 60 * 60 * 1000, 5000);
const nextSlot = new Map<string, number>();

async function pace(host: string, extraMs = 0): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(host) ?? 0) + extraMs;
  if (at - now > MAX_WAIT_MS) throw new SourceBusy();
  nextSlot.set(host, at + MIN_GAP_MS);
  if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
}

async function request(fetcher: Fetcher, url: URL, extraMs = 0): Promise<Response> {
  await pace(url.host, extraMs);
  try {
    return await fetcher(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    throw new SourceFailed("réseau");
  }
}

/** Lit au plus MAX_BYTES puis interprète en JSON. Deux nouveaux essais au plus après un 429 court. */
async function getJson(fetcher: Fetcher, url: URL): Promise<unknown> {
  let response = await request(fetcher, url);
  for (let retry = 0; retry < 2 && response.status === 429; retry++) {
    const wait = Number(response.headers.get("retry-after"));
    if (!(wait >= 0 && wait <= MAX_RETRY_AFTER_S)) throw new SourceBusy();
    await response.body?.cancel();
    response = await request(fetcher, url, wait * 1000);
  }
  if (response.status === 429) throw new SourceBusy();
  if (!response.ok || !response.body) throw new SourceFailed(`HTTP ${response.status}`);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) throw new SourceFailed("réponse trop grande");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new SourceFailed("réponse trop grande");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new SourceFailed("JSON invalide");
  }
}

// ---------------------------------------------------------------- Recherche d'entreprises

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const uniteSchema = z.object({
  siren: z.string().regex(/^\d{9}$/),
  nom_complet: z.string().max(300).nullish(),
  etat_administratif: z.string().nullish(),
  date_creation: isoDate.nullish(),
  date_fermeture: isoDate.nullish(),
  opposition_diffusion_commerciale: z.boolean().nullish(),
  activite_principale: z.string().max(10).nullish(),
  section_activite_principale: z.string().max(2).nullish(),
  tranche_effectif_salarie: z.string().max(2).nullish(),
  siege: z
    .object({
      libelle_commune: z.string().max(200).nullish(),
      code_postal: z.string().max(10).nullish(),
    })
    .nullish(),
});
type Unite = z.output<typeof uniteSchema>;

const searchSchema = z.object({ results: z.array(z.unknown()).max(25) });

async function searchUnites(fetcher: Fetcher, q: string, perPage: number): Promise<Unite[]> {
  const url = new URL(SEARCH_API);
  url.search = new URLSearchParams({
    q,
    per_page: String(perPage),
    page: "1",
    minimal: "true",
    include: "siege",
  }).toString();
  const json = searchSchema.safeParse(await getJson(fetcher, url));
  if (!json.success) throw new SourceFailed("format inattendu");
  return json.data.results.flatMap((row) => {
    const parsed = uniteSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

// Tranches d'effectif salarié de l'INSEE (NN et 00 : pas de salarié connu).
const SIZES: Record<string, string> = {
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

// Sections de la nomenclature NAF rév. 2.
const SECTORS: Record<string, string> = {
  A: "Agriculture, sylviculture et pêche",
  B: "Industries extractives",
  C: "Industrie manufacturière",
  D: "Énergie",
  E: "Eau, assainissement et déchets",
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
  Q: "Santé et action sociale",
  R: "Arts, spectacles et loisirs",
  S: "Autres services",
  T: "Ménages employeurs",
  U: "Organisations extraterritoriales",
};

function sectorOf(unite: Unite): string | null {
  const label = SECTORS[unite.section_activite_principale ?? ""];
  if (!label) return null;
  return unite.activite_principale ? `${label} (NAF ${unite.activite_principale})` : label;
}

function toCandidate(unite: Unite): SirenCandidate {
  // Opposition à la prospection : rien de plus que l'identification n'est repris.
  const optOut = unite.opposition_diffusion_commerciale === true;
  return {
    siren: unite.siren,
    name: unite.nom_complet ?? "Nom non diffusé",
    // Commune et code postal seulement : pas d'adresse (domicile pour un entrepreneur individuel).
    city: unite.siege?.libelle_commune ?? "",
    postalCode: unite.siege?.code_postal ?? "",
    active: unite.etat_administratif === "A",
    createdOn: unite.date_creation ?? null,
    size: optOut ? null : (SIZES[unite.tranche_effectif_salarie ?? ""] ?? null),
    sector: optOut ? null : sectorOf(unite),
  };
}

/** Candidat déjà proposé à l'utilisateur pour ce nom, sans nouvel appel externe.
 * shortcut: cache mémoire d'un seul processus ; après redémarrage, pas d'enrichissement
 * à la confirmation (il faut relancer la recherche). Passer par Redis si plusieurs instances. */
export function cachedCandidate(name: string, siren: string): SirenCandidate | undefined {
  return searchCache.get(name.trim().toLowerCase())?.find((c) => c.siren === siren);
}

/** Entreprises qui peuvent correspondre au nom saisi : à faire confirmer par l'utilisateur. */
export async function searchCandidates(
  name: string,
  beforeUpstream: () => Promise<void>,
  fetcher: Fetcher = fetch,
): Promise<SirenCandidate[]> {
  const key = name.trim().toLowerCase();
  const cached = searchCache.get(key);
  if (cached) return cached;
  await beforeUpstream();
  const candidates = (await searchUnites(fetcher, name, 5)).map(toCandidate);
  searchCache.set(key, candidates);
  return candidates;
}

// ---------------------------------------------------------------- BODACC

const annonceSchema = z.object({
  id: z.string().regex(/^[A-Z]\d{1,20}$/),
  dateparution: isoDate,
  familleavis: z.string().max(40),
  typeavis: z.string().max(40).nullish(),
  jugement: z.string().max(20_000).nullish(),
  modificationsgenerales: z.string().max(20_000).nullish(),
  depot: z.string().max(20_000).nullish(),
});
type Annonce = z.output<typeof annonceSchema>;

const bodaccSchema = z.object({ results: z.array(z.unknown()).max(50) });

async function fetchAnnonces(fetcher: Fetcher, siren: string, since: string): Promise<Annonce[]> {
  const url = new URL(BODACC_API);
  url.search = new URLSearchParams({
    // Seulement les champs utiles : ni listepersonnes, ni adresses.
    select: "id,dateparution,familleavis,typeavis,jugement,modificationsgenerales,depot",
    where: `registre="${siren}" and dateparution >= date'${since}'`,
    order_by: "dateparution desc",
    limit: "30",
  }).toString();
  const json = bodaccSchema.safeParse(await getJson(fetcher, url));
  if (!json.success) throw new SourceFailed("format inattendu");
  return json.data.results.flatMap((row) => {
    const parsed = annonceSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

function readJson(value: string | null | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const field = (value: unknown, max: number): string =>
  typeof value === "string" && value.length <= max ? value.trim() : "";

const bodaccUrl = (id: string) =>
  `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${encodeURIComponent(id)}`;

const LABELS: Record<SignalKind, string> = {
  procedure: "Procédure collective",
  radiation: "Radiation",
  cession: "Vente ou cession",
  capital: "Capital",
  siege: "Transfert de siège",
  dirigeants: "Dirigeants",
  activite: "Activité",
  nom: "Nouveau nom",
  comptes: "Comptes déposés",
  modification: "Modification",
  immatriculation: "Immatriculation",
  creation: "Création",
  fermeture: "Fermeture",
};

/** Résumé en français simple, construit sans reprendre de texte libre de l'annonce. */
export function annonceToSignal(annonce: Annonce): WhyNowSignal | null {
  if (annonce.typeavis && annonce.typeavis !== "annonce") return null;
  const make = (kind: SignalKind, summary: string): WhyNowSignal => ({
    kind,
    label: LABELS[kind],
    date: annonce.dateparution,
    summary,
    url: bodaccUrl(annonce.id),
  });

  switch (annonce.familleavis) {
    case "collective":
    case "conciliation":
    case "retablissement_professionnel": {
      // La nature est un intitulé juridique (« Jugement d'ouverture… »), sans nom de personne.
      const nature = field(readJson(annonce.jugement).nature, 160);
      return make(
        "procedure",
        /^jugement/i.test(nature) ? `${nature}.` : "Jugement publié au BODACC.",
      );
    }
    case "radiation":
      return make("radiation", "Radiée du registre du commerce.");
    case "vente":
      return make("cession", "Vente ou cession d'un fonds de commerce publiée.");
    case "immatriculation":
      return make(
        "immatriculation",
        "Nouvelle immatriculation (transfert ou nouvel établissement).",
      );
    case "creation":
      return make("creation", "Création d'établissement publiée.");
    case "dpc": {
      const depot = readJson(annonce.depot);
      const year = field(depot.dateCloture, 10).slice(0, 4);
      return make(
        "comptes",
        /^\d{4}$/.test(year)
          ? `Comptes de l'exercice ${year} déposés.`
          : "Comptes annuels déposés.",
      );
    }
    case "modification": {
      const text = field(readJson(annonce.modificationsgenerales).descriptif, 500).toLowerCase();
      if (text.includes("capital")) {
        if (text.includes("augmentation")) return make("capital", "Augmentation de capital.");
        if (text.includes("réduction")) return make("capital", "Réduction de capital.");
        return make("capital", "Modification du capital.");
      }
      if (/si[eè]ge|transfert/.test(text)) return make("siege", "Le siège a changé d'adresse.");
      if (/d[ée]nomination/.test(text)) return make("nom", "L'entreprise a changé de nom.");
      if (/administration|dirigeant|g[ée]ran|pr[ée]sident|directeur/.test(text))
        return make("dirigeants", "Changement dans la direction.");
      if (text.includes("activit")) return make("activite", "Changement d'activité.");
      return make("modification", "Modification au registre du commerce.");
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- signaux

const frDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export function sinceDate(now: Date): string {
  const since = new Date(now);
  since.setUTCMonth(since.getUTCMonth() - SIGNAL_WINDOW_MONTHS);
  return since.toISOString().slice(0, 10);
}

export function buildSignals(unite: Unite, annonces: Annonce[], now = new Date()): CompanySignals {
  const since = sinceDate(now);
  const officialUrl = `https://annuaire-entreprises.data.gouv.fr/entreprise/${unite.siren}`;
  // Comptes annuels et consolidés d'un même exercice : un seul signal.
  const seen = new Set<string>();
  const signals = annonces.flatMap((a) => {
    const signal = annonceToSignal(a);
    if (!signal) return [];
    const key = signal.kind === "comptes" ? signal.summary : signal.url;
    if (seen.has(key)) return [];
    seen.add(key);
    return [signal];
  });
  if (unite.date_fermeture && unite.date_fermeture >= since) {
    signals.push({
      kind: "fermeture",
      label: LABELS.fermeture,
      date: unite.date_fermeture,
      summary: "Entreprise fermée au répertoire SIRENE.",
      url: officialUrl,
    });
  }
  if (unite.date_creation && unite.date_creation >= since) {
    signals.push({
      kind: "creation",
      label: LABELS.creation,
      date: unite.date_creation,
      summary: "Entreprise créée il y a moins de deux ans.",
      url: officialUrl,
    });
  }
  signals.sort((a, b) => b.date.localeCompare(a.date));

  const active = unite.etat_administratif === "A";
  const procedure = signals.find((s) => s.kind === "procedure" || s.kind === "radiation");
  let alert: string | null = null;
  if (!active) {
    alert = unite.date_fermeture
      ? `Entreprise cessée le ${frDate(unite.date_fermeture)}.`
      : "Entreprise cessée.";
  } else if (procedure) {
    alert = `${procedure.label} publiée le ${frDate(procedure.date)}.`;
  }

  return {
    siren: unite.siren,
    name: unite.nom_complet ?? "Nom non diffusé",
    active,
    alert,
    optOutProspecting: unite.opposition_diffusion_commerciale === true,
    signals: signals.slice(0, 20),
    url: officialUrl,
  };
}

export async function fetchCompanySignals(
  siren: string,
  beforeUpstream: () => Promise<void>,
  fetcher: Fetcher = fetch,
  now = new Date(),
): Promise<CompanySignals | null> {
  if (!/^\d{9}$/.test(siren)) return null;
  const cached = signalsCache.get(siren);
  if (cached) return cached;
  await beforeUpstream();
  const unite = (await searchUnites(fetcher, siren, 1)).find((u) => u.siren === siren);
  if (!unite) return null;
  const annonces = await fetchAnnonces(fetcher, siren, sinceDate(now));
  const result = buildSignals(unite, annonces, now);
  signalsCache.set(siren, result);
  return result;
}
