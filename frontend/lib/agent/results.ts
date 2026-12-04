// frontend/lib/agent/results.ts
// Agent IA : fusion des recherches et passage d'une entreprise trouvée à une fiche.

import { leadInputSchema, type ParsedLeadInput } from "@shared/domain/lead";
import { NAF_SECTIONS, type MapPlace, type NafSection } from "@shared/domain/map";

/** Libellé d'activité ; quand le registre ne donne que le code, on affiche le secteur. */
export function activity(place: MapPlace): string {
  if (!/^\d{2}\.\d{2}[A-Z]$/.test(place.industry)) return place.industry;
  return NAF_SECTIONS[place.section as NafSection] ?? place.industry;
}

/** Ajoute les nouvelles entreprises (une ligne par SIREN), sans celles déjà écartées. */
export function mergeResults(
  current: MapPlace[],
  found: MapPlace[],
  dismissed: ReadonlySet<string>,
): MapPlace[] {
  const seen = new Set(current.map((p) => p.siren));
  const added = found.filter((p) => {
    if (seen.has(p.siren) || dismissed.has(p.siren)) return false;
    seen.add(p.siren);
    return true;
  });
  return [...current, ...added];
}

/** Un prospect est une personne : sans dirigeant publié, pas de fiche inventée. */
export function placeToLead(place: MapPlace): ParsedLeadInput | null {
  if (!place.director) return null;
  return leadInputSchema.parse({
    name: place.director.name,
    title: place.director.role,
    company: place.name.slice(0, 200),
    industry: activity(place).slice(0, 200),
    location: place.city,
    signal: `Trouvé par l'agent · SIREN ${place.siren}`,
    tags: ["agent"],
  });
}
