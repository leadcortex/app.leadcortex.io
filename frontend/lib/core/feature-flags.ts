// frontend/lib/core/feature-flags.ts
//
// Fonctionnalités mises en pause pour le MVP (voir docs/MVP-PLAN.md, section 5).
// Les pages de ces modules sont rangées dans mis-de-cote/ (voir son README) :
// pour en réactiver une, remettre son dossier dans frontend/routes/app/, puis
// définir la variable correspondante à "true" (ex. VITE_FEATURE_ACADEMY=true)
// et relancer le build. Tant qu'un module est en pause, tout lien vers lui est
// retiré de l'interface (navigation, recherche, suggestions...).

const on = (value: string | undefined) => value === "true";

export const FEATURES = {
  academy: on(import.meta.env.VITE_FEATURE_ACADEMY),
  workflows: on(import.meta.env.VITE_FEATURE_WORKFLOWS),
  sequences: on(import.meta.env.VITE_FEATURE_SEQUENCES),
  calls: on(import.meta.env.VITE_FEATURE_CALLS),
  visitors: on(import.meta.env.VITE_FEATURE_VISITORS),
  meetings: on(import.meta.env.VITE_FEATURE_MEETINGS),
  forms: on(import.meta.env.VITE_FEATURE_FORMS),
  conversations: on(import.meta.env.VITE_FEATURE_CONVERSATIONS),
  leadex: on(import.meta.env.VITE_FEATURE_LEADEX),
  // L'assistant IA fait partie du MVP : actif sauf si VITE_FEATURE_ASSISTANT=false.
  assistant: import.meta.env.VITE_FEATURE_ASSISTANT !== "false",
  // Enrichissement par les registres publics : de retour, actif par défaut.
  enrichment: import.meta.env.VITE_FEATURE_ENRICHMENT !== "false",
  hub: on(import.meta.env.VITE_FEATURE_HUB),
  lists: on(import.meta.env.VITE_FEATURE_LISTS),
  saved: on(import.meta.env.VITE_FEATURE_SAVED),
  analytics: on(import.meta.env.VITE_FEATURE_ANALYTICS),
  deals: on(import.meta.env.VITE_FEATURE_DEALS),
  tasks: on(import.meta.env.VITE_FEATURE_TASKS),
} as const;

export type FeatureKey = keyof typeof FEATURES;

/** Modules liés à une page de l'app : route, nom affiché, interrupteur. */
const ROUTED_FEATURES: ReadonlyArray<{ route: string; label: string; key: FeatureKey }> = [
  { route: "/app/academy", label: "Académie", key: "academy" },
  { route: "/app/workflows", label: "Workflows", key: "workflows" },
  { route: "/app/enrichment", label: "Enrichissement", key: "enrichment" },
  { route: "/app/sequences", label: "Séquences", key: "sequences" },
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
  { route: "/app/deals", label: "Opportunités", key: "deals" },
  { route: "/app/tasks", label: "Tâches", key: "tasks" },
];

const PAUSED = ROUTED_FEATURES.filter((f) => !FEATURES[f.key]);

/** Préfixes de routes des fonctionnalités en pause, pour marquer la navigation. */
export const PAUSED_ROUTES: readonly string[] = PAUSED.map((f) => f.route);

/** Nom de la fonctionnalité en pause qui couvre ce chemin, sinon null. */
export function pausedFeatureFor(pathname: string): string | null {
  const match = PAUSED.find((f) => pathname === f.route || pathname.startsWith(`${f.route}/`));
  return match ? match.label : null;
}

/** Vrai si ce lien mène à une fonctionnalité en pause : il ne doit pas être affiché. */
export function isPausedRoute(to: string | undefined | null): boolean {
  if (!to) return false;
  return pausedFeatureFor(to.split(/[?#]/)[0] ?? to) !== null;
}

export const PAUSED_BADGE = "Bientôt";
