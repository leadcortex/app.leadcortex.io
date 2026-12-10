// frontend/components/agent/agent-previews.ts
// Logique pure de l'espace de travail : quels aperçus une commande crée, et lequel est montré en grand.

import type { AgentCommand } from "@shared/domain/agent";

export type SectionId = "prospects" | "companies" | "map" | "enrich" | "mail" | "file";

/** Un aperçu par section, avec l'heure de sa dernière mise à jour. */
export type Preview = { section: SectionId; at: number };

const MENTIONS_MAP = /\b(carte|map)\b/i;

/** Sections réellement concernées par une commande (une recherche n'ouvre la carte que si on la demande). */
export function sectionsFor(type: AgentCommand["type"], instruction = ""): SectionId[] {
  switch (type) {
    case "search":
      return MENTIONS_MAP.test(instruction) ? ["companies", "map"] : ["companies"];
    case "save_companies":
      return ["companies"];
    case "open_map":
      return ["map"];
    case "create_prospects":
    case "open_sheet":
    case "to_list":
      return ["prospects"];
    case "enrich":
      return ["enrich"];
    case "mail_search":
    case "mail_draft":
      return ["mail"];
    case "export_csv":
      return ["file"];
  }
}

/** Ajoute ou remet en tête l'aperçu d'une section (le plus récent en haut). */
export function addPreview(list: Preview[], next: Preview): Preview[] {
  return [next, ...list.filter((p) => p.section !== next.section)];
}

/** Aperçu affiché en grand : le choisi, sinon l'unique s'il n'y en a qu'un, sinon la liste (null). */
export function resolveFocus(list: Preview[], focus: SectionId | null): SectionId | null {
  if (focus && list.some((p) => p.section === focus)) return focus;
  return list.length === 1 ? list[0]!.section : null;
}
