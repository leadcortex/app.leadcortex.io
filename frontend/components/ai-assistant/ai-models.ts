// frontend/components/ai-assistant/ai-models.ts
// Modèles et niveaux d'effort proposés pour chaque IA. Le menu du champ de saisie s'adapte
// à l'IA choisie : Claude n'a pas les mêmes modèles ni les mêmes réglages que ChatGPT.
// Les fournisseurs renomment souvent leurs modèles : cette liste est le seul endroit à tenir à jour.

import type { AiBrand } from "./model-selector-types";

export type ModelDef = {
  id: string;
  name: string;
  /** Nom court pour le bouton du champ de saisie. */
  short?: string;
  description?: string;
  /** Mention à droite du nom. */
  badge?: { label: string; tone: "credits" | "retiring" | "new" };
  /** Rangé dans « Plus de modèles ». */
  more?: boolean;
};

export type EffortDef = {
  id: string;
  label: string;
  recommended?: boolean;
  warning?: string;
};

export type BrandModels = {
  models: ModelDef[];
  defaultModel: string;
  /** Réglage d'effort (absent : le modèle n'en propose pas). */
  effort?: { title: string; help: string; levels: EffortDef[]; default: string };
  note?: string;
};

const CREDITS = { label: "Nécessite des crédits d'utilisation", tone: "credits" as const };

const REASONING = (levels: EffortDef[], def: string, title = "Effort") => ({
  title,
  help: "Un effort plus élevé donne des réponses plus approfondies, mais prend plus de temps et consomme vos limites plus vite.",
  levels,
  default: def,
});

export const BRAND_MODELS: Record<AiBrand, BrandModels> = {
  claude: {
    defaultModel: "sonnet-5.5",
    models: [
      {
        id: "fable-5.2",
        name: "Fable 5.2",
        description: "Pour vos défis les plus difficiles",
        badge: CREDITS,
      },
      {
        id: "opus-5.5",
        name: "Opus 5.5",
        description: "Pour le travail complexe et les tâches quotidiennes",
      },
      {
        id: "sonnet-5.5",
        name: "Sonnet 5.5",
        description: "Le plus efficace pour les tâches plus simples",
      },
      {
        id: "haiku-5.5",
        name: "Haiku 5.5",
        description: "Le plus rapide pour des réponses rapides",
      },
      { id: "opus-5", name: "Opus 5", more: true },
      { id: "opus-4.8", name: "Opus 4.8", more: true },
      { id: "opus-4.7", name: "Opus 4.7", more: true },
      { id: "opus-4.6", name: "Opus 4.6", more: true },
      { id: "sonnet-5", name: "Sonnet 5", more: true },
      {
        id: "sonnet-4.6",
        name: "Sonnet 4.6",
        more: true,
        badge: { label: "Disponible jusqu'au 8 déc.", tone: "retiring" },
      },
    ],
    effort: REASONING(
      [
        { id: "low", label: "Faible" },
        { id: "medium", label: "Moyen", recommended: true },
        { id: "high", label: "Élevé" },
        { id: "extra", label: "Extra" },
        { id: "max", label: "Max", warning: "4× ou plus d'utilisation" },
      ],
      "medium",
    ),
    note: "Fable nécessite des crédits d'utilisation.",
  },
  chatgpt: {
    defaultModel: "gpt-5",
    models: [
      { id: "gpt-5", name: "GPT-5", description: "Le plus capable, pour les tâches complexes" },
      { id: "gpt-5-mini", name: "GPT-5 mini", description: "Rapide et économique au quotidien" },
      {
        id: "gpt-5-nano",
        name: "GPT-5 nano",
        description: "Le plus rapide, pour les tâches simples",
      },
      { id: "gpt-4.1", name: "GPT-4.1", more: true },
      { id: "gpt-4o", name: "GPT-4o", more: true },
      { id: "o3", name: "o3", more: true },
    ],
    effort: REASONING(
      [
        { id: "minimal", label: "Minimal" },
        { id: "low", label: "Faible" },
        { id: "medium", label: "Moyen", recommended: true },
        { id: "high", label: "Élevé", warning: "Plus lent" },
      ],
      "medium",
      "Raisonnement",
    ),
  },
  gemini: {
    defaultModel: "gemini-2.5-flash",
    models: [
      {
        id: "gemini-2.5-pro",
        name: "Gemini 2.5 Pro",
        short: "2.5 Pro",
        description: "Raisonnement poussé et grand contexte",
      },
      {
        id: "gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        short: "2.5 Flash",
        description: "Rapide et polyvalent",
      },
      {
        id: "gemini-2.5-flash-lite",
        name: "Gemini 2.5 Flash-Lite",
        short: "Flash-Lite",
        description: "Le plus léger et le moins cher",
      },
      { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash", short: "2.0 Flash", more: true },
    ],
    effort: REASONING(
      [
        { id: "off", label: "Désactivée" },
        { id: "dynamic", label: "Automatique", recommended: true },
        { id: "high", label: "Approfondie", warning: "Plus lent" },
      ],
      "dynamic",
      "Réflexion",
    ),
  },
  perplexity: {
    defaultModel: "sonar-pro",
    models: [
      { id: "sonar", name: "Sonar", description: "Recherche rapide avec sources" },
      { id: "sonar-pro", name: "Sonar Pro", description: "Recherche approfondie, plus de sources" },
      {
        id: "sonar-reasoning-pro",
        name: "Sonar Reasoning Pro",
        short: "Reasoning Pro",
        description: "Recherche avec raisonnement",
      },
      {
        id: "sonar-deep-research",
        name: "Sonar Deep Research",
        short: "Deep Research",
        description: "Rapport complet, plusieurs minutes",
      },
    ],
    effort: {
      title: "Profondeur de recherche",
      help: "Plus de sources consultées donne des réponses plus complètes, mais plus lentes.",
      levels: [
        { id: "low", label: "Faible" },
        { id: "medium", label: "Moyenne", recommended: true },
        { id: "high", label: "Élevée" },
      ],
      default: "medium",
    },
  },
  deepseek: {
    defaultModel: "deepseek-chat",
    models: [
      {
        id: "deepseek-chat",
        name: "DeepSeek Chat",
        short: "Chat",
        description: "Généraliste rapide",
      },
      {
        id: "deepseek-reasoner",
        name: "DeepSeek Reasoner",
        short: "Reasoner",
        description: "Raisonnement pas à pas",
      },
    ],
  },
  mistral: {
    defaultModel: "mistral-medium",
    models: [
      {
        id: "mistral-large",
        name: "Mistral Large",
        short: "Large",
        description: "Le plus capable",
      },
      {
        id: "mistral-medium",
        name: "Mistral Medium",
        short: "Medium",
        description: "Équilibre qualité et coût",
      },
      {
        id: "mistral-small",
        name: "Mistral Small",
        short: "Small",
        description: "Rapide et économique",
      },
      {
        id: "magistral-medium",
        name: "Magistral Medium",
        short: "Magistral",
        description: "Raisonnement",
        more: true,
      },
      { id: "codestral", name: "Codestral", more: true },
    ],
  },
  groq: {
    defaultModel: "llama-3.3-70b",
    models: [
      { id: "llama-3.3-70b", name: "Llama 3.3 70B", description: "Polyvalent, très rapide" },
      { id: "llama-3.1-8b", name: "Llama 3.1 8B", description: "Le plus rapide" },
      { id: "gpt-oss-120b", name: "GPT-OSS 120B", description: "Raisonnement ouvert" },
    ],
  },
};

export function modelsFor(brand: AiBrand): BrandModels {
  return BRAND_MODELS[brand];
}

export function resolveModel(brand: AiBrand, id?: string): ModelDef {
  const b = BRAND_MODELS[brand];
  return (
    b.models.find((m) => m.id === id) ??
    b.models.find((m) => m.id === b.defaultModel) ??
    b.models[0]!
  );
}

export function resolveEffort(brand: AiBrand, id?: string): EffortDef | null {
  const e = BRAND_MODELS[brand].effort;
  if (!e) return null;
  return (
    e.levels.find((l) => l.id === id) ?? e.levels.find((l) => l.id === e.default) ?? e.levels[0]!
  );
}
