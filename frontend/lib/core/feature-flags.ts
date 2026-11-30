// frontend/lib/core/feature-flags.ts
//
// Fonctionnalités mises en pause pour le MVP (voir docs/MVP-PLAN.md, section 5).
// Le code reste en place : pour réactiver une fonctionnalité, définir la
// variable d'environnement correspondante à "true" (ex. VITE_FEATURE_ACADEMY=true)
// puis relancer le build.

const on = (value: string | undefined) => value === "true";

export const FEATURES = {
  academy: on(import.meta.env.VITE_FEATURE_ACADEMY),
  workflows: on(import.meta.env.VITE_FEATURE_WORKFLOWS),
  enrichment: on(import.meta.env.VITE_FEATURE_ENRICHMENT),
  calls: on(import.meta.env.VITE_FEATURE_CALLS),
  visitors: on(import.meta.env.VITE_FEATURE_VISITORS),
  meetings: on(import.meta.env.VITE_FEATURE_MEETINGS),
  forms: on(import.meta.env.VITE_FEATURE_FORMS),
  conversations: on(import.meta.env.VITE_FEATURE_CONVERSATIONS),
  leadex: on(import.meta.env.VITE_FEATURE_LEADEX),
  assistant: on(import.meta.env.VITE_FEATURE_ASSISTANT),
  hub: on(import.meta.env.VITE_FEATURE_HUB),
  lists: on(import.meta.env.VITE_FEATURE_LISTS),
  saved: on(import.meta.env.VITE_FEATURE_SAVED),
  analytics: on(import.meta.env.VITE_FEATURE_ANALYTICS),
} as const;

export type FeatureKey = keyof typeof FEATURES;

/** Modules liés à une page de l'app : route, nom affiché, interrupteur. */
const ROUTED_FEATURES: ReadonlyArray<{ route: string; label: string; key: FeatureKey }> = [
  { route: "/app/academy", label: "Académie", key: "academy" },
  { route: "/app/workflows", label: "Workflows", key: "workflows" },
  { route: "/app/enrichment", label: "Enrichissement", key: "enrichment" },
  { route: "/app/calls", label: "Appels", key: "calls" },
  { route: "/app/visitors", label: "Visiteurs", key: "visitors" },
  { route: "/app/meetings", label: "Rendez-vous", key: "meetings" },
  { route: "/app/forms", label: "Formulaires", key: "forms" },
  { route: "/app/conversations", label: "Conversations", key: "conversations" },
  { route: "/app/leadex-ia", label: "Leadex IA", key: "leadex" },
  { route: "/app/hub", label: "Hub", key: "hub" },
  { route: "/app/lists", label: "Listes", key: "lists" },
  { route: "/app/saved", label: "Éléments enregistrés", key: "saved" },
  { route: "/app/analytics", label: "Analyses", key: "analytics" },
];

const PAUSED = ROUTED_FEATURES.filter((f) => !FEATURES[f.key]);

/** Préfixes de routes des fonctionnalités en pause, pour marquer la navigation. */
export const PAUSED_ROUTES: readonly string[] = PAUSED.map((f) => f.route);

/** Nom de la fonctionnalité en pause qui couvre ce chemin, sinon null. */
export function pausedFeatureFor(pathname: string): string | null {
  const match = PAUSED.find((f) => pathname === f.route || pathname.startsWith(`${f.route}/`));
  return match ? match.label : null;
}

export const PAUSED_BADGE = "Bientôt";
