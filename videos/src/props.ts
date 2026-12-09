// FICHIER UNIQUE À MODIFIER : textes, couleurs et durées de la vidéo « Bienvenue ».
// Les libellés des 4 étapes reprennent frontend/lib/onboarding/index.ts (ONBOARDING_STEPS).
// Tout est aussi éditable dans Remotion Studio (panneau « Props » à droite).
import { z } from "zod";
import { zColor } from "@remotion/zod-types";

export const bienvenueSchema = z.object({
  // Textes
  introEyebrow: z.string(),
  introTitle: z.string(),
  introSubtitle: z.string(),
  stepWord: z.string(), // « Étape » -> « Étape 1 / 4 »
  steps: z.array(
    z.object({
      label: z.string(),
      overview: z.string(),
      cta: z.string(),
    }),
  ),
  outroTitle: z.string(),
  outroSubtitle: z.string(),
  // Couleurs (60 % fond, 30 % surface, 10 % accent vert)
  background: zColor(),
  surface: zColor(),
  surfaceHigh: zColor(),
  text: zColor(),
  muted: zColor(),
  accent: zColor(),
  accentText: zColor(), // texte posé sur le vert
  // Durées en secondes
  introSeconds: z.number().min(1).max(10),
  stepSeconds: z.number().min(2).max(10),
  outroSeconds: z.number().min(1).max(10),
});

export type BienvenueProps = z.infer<typeof bienvenueSchema>;

// Couleurs : équivalents hex du thème sombre de frontend/styles.css
// (background oklch 0.178, surface 0.218, primary oklch 0.77 0.17 152).
export const bienvenueDefaults: BienvenueProps = {
  introEyebrow: "Bienvenue",
  introTitle: "Bienvenue sur Sonavit",
  introSubtitle: "Démarrez en quatre étapes.",
  stepWord: "Étape",
  steps: [
    {
      label: "Ajouter des prospects",
      overview: "Trouvez les bonnes entreprises et les bons contacts.",
      cta: "Commencer",
    },
    {
      label: "Enrichir vos contacts",
      overview: "Obtenez des informations fiables et à jour.",
      cta: "En savoir plus",
    },
    {
      label: "Créer une séquence",
      overview: "Automatisez vos prises de contact et engagez vos prospects.",
      cta: "En savoir plus",
    },
    {
      label: "Suivre vos résultats",
      overview: "Analysez vos performances et convertissez plus.",
      cta: "Découvrir",
    },
  ],
  outroTitle: "À vous de jouer",
  outroSubtitle: "Commencez par ajouter vos premiers prospects.",
  background: "#1b1b1b",
  surface: "#252525",
  surfaceHigh: "#323232",
  text: "#f3f3f3",
  muted: "#b4b4b4",
  accent: "#3fd07a",
  accentText: "#0d1f14",
  introSeconds: 3.5,
  stepSeconds: 4.5,
  outroSeconds: 3.5,
};

export const FPS = 30;

export const totalFrames = (p: BienvenueProps) =>
  Math.round((p.introSeconds + p.steps.length * p.stepSeconds + p.outroSeconds) * FPS);
