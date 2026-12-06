// src/server/map/map.server.ts
//
// Carte Lead côté serveur : géocodage des fiches, suggestions d'entreprises
// autour d'un point et préparation d'une recherche à partir d'une demande écrite
// (avec l'IA de l'utilisateur si une clé existe, sinon par règles simples).

import type { z } from "zod";

import {
  aiPlanSchema,
  extractPlaces,
  geocodeSchema,
  guessNafSection,
  isNafCode,
  isNafSection,
  MAX_ZONES,
  NAF_SECTIONS,
  nearbySchema,
  planSchema,
  type GeoPoint,
  type MapContext,
  type MapPlace,
  type MapSearchPlan,
  type MapZone,
  type NearbyInput,
  type PlanInput,
} from "../../shared/domain/map";
import {
  loadUserData,
  streamReply,
  type ResolvedKey,
  serverKey,
} from "../assistant/assistant.server";
import { getCurrentUser } from "../auth/session.server";
import { isSameOriginRequest } from "../http/web.server";
import { assertPaidAccess } from "../billing/access.server";
import { consumeAiQuota } from "../security/ai-quota.server";
import { logServerError } from "../security/log-error.server";
import { getRateLimitStorage } from "../security/rate-limit.server";
import { geocode, searchNearby } from "./map-sources.server";

const MAP_RULE = { window: 60, max: 40 } as const;

function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Demande de carte invalide.");
  return result.data;
}

export const parseGeocode = (data: unknown) => parseOrRefuse(geocodeSchema, data);
export const parseNearby = (data: unknown): NearbyInput => parseOrRefuse(nearbySchema, data);
export const parsePlan = (data: unknown): PlanInput => parseOrRefuse(planSchema, data);

async function requireUser(request: Request, post = true) {
  if (post && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

/** Limite les appels aux services publics : 40 par minute et par compte. */
async function assertMapQuota(userId: string): Promise<void> {
  await assertPaidAccess(userId);
  const result = await getRateLimitStorage().consume(`map:${userId}`, MAP_RULE);
  if (!result.allowed) throw new Error("Trop de recherches d'affilée. Réessaie dans un moment.");
}

export async function mapContextForRequest(request: Request): Promise<MapContext> {
  const user = await requireUser(request, false);
  const { profile } = await loadUserData(user.id);
  const target = (profile?.icp || profile?.sector || "").trim();
  return { section: guessNafSection(profile?.icp) ?? guessNafSection(profile?.sector), target };
}

export async function geocodeForRequest(
  request: Request,
  input: z.output<typeof geocodeSchema>,
): Promise<Record<string, GeoPoint | null>> {
  const user = await requireUser(request);
  await assertMapQuota(user.id);
  const unique = [...new Set(input.places.map((p) => p.trim()))];
  const out: Record<string, GeoPoint | null> = {};
  // Par petits groupes : les services gratuits limitent le débit.
  for (let i = 0; i < unique.length; i += 5) {
    const batch = unique.slice(i, i + 5);
    const points = await Promise.all(batch.map((place) => geocode(place).catch(() => null)));
    batch.forEach((place, index) => {
      out[place] = points[index] ?? null;
    });
  }
  return out;
}

export async function nearbyForRequest(request: Request, input: NearbyInput): Promise<MapPlace[]> {
  const user = await requireUser(request);
  await assertMapQuota(user.id);
  try {
    return await searchNearby(input);
  } catch (error) {
    logServerError("carte", error);
    throw new Error("Le registre des entreprises ne répond pas. Réessaie dans un instant.");
  }
}

// ---------------------------------------------------------------- recherche IA

const PLAN_SYSTEM = [
  "Tu prépares une recherche d'entreprises sur une carte pour un outil de prospection B2B.",
  "La recherche utilise le registre SIRENE (entreprises françaises) autour de points géographiques.",
  "Réponds uniquement avec un objet JSON, sans texte autour, de la forme :",
  '{"zones":[{"place":"Lyon, France","radiusKm":10}],"section":"J","naf":"62.01Z","summary":"Agences web à Lyon"}',
  `- zones : 1 à ${MAX_ZONES} lieux précis (ville, quartier ou adresse, avec le pays), rayon en km entre 1 et 30.`,
  "- section : une lettre de section NAF (A à S) qui correspond au type d'entreprise cherché, ou null.",
  "- naf : un code NAF précis (format 62.01Z) seulement si tu es sûr, sinon null.",
  "- summary : une phrase courte en français qui dit ce que tu cherches et où.",
  'Si la demande ne cite aucun lieu, mets une seule zone avec place égale à "ICI".',
].join("\n");

/** Premier objet JSON trouvé dans une réponse d'IA. */
export function readJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

type DraftPlan = {
  zones: { place: string; radiusKm: number }[];
  section: MapSearchPlan["section"];
  naf: string | null;
  summary: string;
  usedAi: boolean;
};

/** Plan sans IA : lieux après « à », « autour de »… et secteur deviné par mots-clés. */
export function ruleBasedPlan(instruction: string): DraftPlan {
  const places = extractPlaces(instruction);
  const section = guessNafSection(instruction);
  const zones = (places.length ? places : ["ICI"]).map((place) => ({ place, radiusKm: 10 }));
  const what = section ? NAF_SECTIONS[section].toLowerCase() : "entreprises";
  const where = places.length ? places.join(", ") : "la zone affichée";
  return { zones, section, naf: null, summary: `Recherche : ${what} · ${where}`, usedAi: false };
}

async function aiPlan(key: ResolvedKey, instruction: string, signal: AbortSignal) {
  let text = "";
  const messages = [{ role: "user" as const, content: instruction }];
  for await (const delta of streamReply(key, PLAN_SYSTEM, messages, signal)) {
    text += delta;
    if (text.length > 4000) break;
  }
  const parsed = aiPlanSchema.safeParse(readJsonObject(text));
  if (!parsed.success || parsed.data.zones.length === 0) return null;
  const { zones, section, naf, summary } = parsed.data;
  return {
    zones: zones.map((z) => ({ place: z.place, radiusKm: Math.min(30, Math.max(1, z.radiusKm)) })),
    section: isNafSection(section) ? section : null,
    naf: isNafCode(naf) ? naf : null,
    summary: summary?.trim() || instruction,
    usedAi: true,
  } satisfies DraftPlan;
}

export async function planForRequest(request: Request, input: PlanInput): Promise<MapSearchPlan> {
  const user = await requireUser(request);
  await assertMapQuota(user.id);

  let draft: DraftPlan | null = null;
  const { key: userKey } = await loadUserData(user.id);
  const key = userKey ?? serverKey();
  if (key && (await consumeAiQuota(user.id)) === null) {
    try {
      draft = await aiPlan(key, input.instruction, AbortSignal.timeout(20_000));
    } catch (error) {
      logServerError("carte-ia", error);
    }
  }
  draft ??= ruleBasedPlan(input.instruction);

  const zones: MapZone[] = [];
  for (const zone of draft.zones.slice(0, MAX_ZONES)) {
    if (zone.place.trim().toUpperCase() === "ICI") {
      if (input.center)
        zones.push({ ...input.center, label: "Zone affichée", radiusKm: zone.radiusKm });
      continue;
    }
    const point = await geocode(zone.place).catch(() => null);
    if (point) zones.push({ ...point, radiusKm: zone.radiusKm });
  }
  if (zones.length === 0 && input.center) {
    zones.push({ ...input.center, label: "Zone affichée", radiusKm: 10 });
  }

  return {
    zones,
    section: draft.section,
    naf: draft.naf,
    summary: draft.summary,
    usedAi: draft.usedAi,
  };
}
