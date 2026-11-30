// frontend/lib/core/feature-flags.ts
//
// Fonctionnalités secondaires mises en pause avant le lancement.
// Le code reste en place : pour réactiver une fonctionnalité, définir la
// variable d'environnement correspondante à "true" (ex. VITE_FEATURE_ACADEMY=true)
// puis relancer le build.

export const FEATURES = {
  academy: import.meta.env.VITE_FEATURE_ACADEMY === "true",
  workflows: import.meta.env.VITE_FEATURE_WORKFLOWS === "true",
} as const;

export type FeatureKey = keyof typeof FEATURES;

/** Préfixes de routes des fonctionnalités en pause, pour marquer la navigation. */
export const PAUSED_ROUTES: readonly string[] = [
  ...(FEATURES.academy ? [] : ["/app/academy"]),
  ...(FEATURES.workflows ? [] : ["/app/workflows"]),
];

export const PAUSED_BADGE = "Bientôt";
