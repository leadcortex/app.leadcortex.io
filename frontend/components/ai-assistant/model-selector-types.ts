// frontend/components/ai-assistant/model-selector-types.ts

export type AiBrand =
  "claude" | "gemini" | "chatgpt" | "perplexity" | "deepseek" | "mistral" | "groq";

export type AiRole = "research" | "work";

export type ApiProvider =
  "anthropic" | "openai" | "google" | "perplexity" | "deepseek" | "mistral" | "groq";

export interface AiBrandInfo {
  id: AiBrand;

  name: string;

  providerLabel: string;

  providerKey: ApiProvider;
  description: string;

  roles: AiRole[];

  included: boolean;
}

export const AI_BRANDS: AiBrandInfo[] = [
  {
    id: "claude",
    name: "Claude",
    providerLabel: "Anthropic",
    providerKey: "anthropic",
    description: "Excellente rédaction, raisonnement nuancé et analyse fine.",
    roles: ["research", "work"],
    included: true,
  },
  {
    id: "gemini",
    name: "Gemini",
    providerLabel: "Google",
    providerKey: "google",
    description: "Polyvalent, rapide, avec une grande fenêtre de contexte.",
    roles: ["research", "work"],
    included: true,
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    providerLabel: "OpenAI",
    providerKey: "openai",
    description: "Référence généraliste, robuste sur tous les sujets.",
    roles: ["research", "work"],
    included: true,
  },
  {
    id: "perplexity",
    name: "Perplexity",
    providerLabel: "Perplexity",
    providerKey: "perplexity",
    description: "Recherche web augmentée avec citations de sources.",
    roles: ["research"],
    included: true,
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    providerLabel: "DeepSeek",
    providerKey: "deepseek",
    description: "Raisonnement structuré et analytique.",
    roles: ["research", "work"],
    included: false,
  },
  {
    id: "mistral",
    name: "Mistral",
    providerLabel: "Mistral",
    providerKey: "mistral",
    description: "Modèles européens rapides et efficaces.",
    roles: ["research", "work"],
    included: false,
  },
  {
    id: "groq",
    name: "Groq",
    providerLabel: "Groq",
    providerKey: "groq",
    description: "Inférence ultra-rapide pour les tâches courtes.",
    roles: ["research", "work"],
    included: false,
  },
];

export function getBrand(id: AiBrand): AiBrandInfo {
  return AI_BRANDS.find((b) => b.id === id) ?? AI_BRANDS[0]!;
}

export function brandsForRole(role: AiRole, mode: SelectionType): AiBrandInfo[] {
  return AI_BRANDS.filter((b) => {
    if (!b.roles.includes(role)) return false;
    if (mode === "app") return b.included;
    return true;
  });
}

export function getProviderLabel(provider: ApiProvider): string {
  const found = AI_BRANDS.find((b) => b.providerKey === provider);
  return found?.providerLabel ?? provider;
}

export function brandsForProvider(provider: ApiProvider): AiBrandInfo[] {
  return AI_BRANDS.filter((b) => b.providerKey === provider);
}

export interface TeamConfig {
  research: AiBrand;

  work: AiBrand;
}

export type SelectionType = "app" | "user-key";

export type ApiKeyStatus = "active" | "paused" | "revoked";

/**
 * Clé API telle que le navigateur la voit : la clé elle-même reste chiffrée
 * sur le serveur et n'est JAMAIS renvoyée. Seuls ses 4 derniers caractères
 * servent à la reconnaître.
 */
export interface StoredApiKey {
  id: string;
  provider: ApiProvider;
  label?: string | null;
  last4: string;
  status: ApiKeyStatus;
  createdAt?: number;
  lastUsedAt?: number | null;
  lastVerifiedAt?: number | null;
  revokedAt?: number | null;
}

export interface UserApiKeyConfig {
  provider: ApiProvider;
}

export interface ModelConfig {
  type: SelectionType;
  team: TeamConfig;

  userApiKeyConfig?: UserApiKeyConfig;
}

export const DEFAULT_TEAM: TeamConfig = {
  research: "gemini",
  work: "claude",
};

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  type: "app",
  team: DEFAULT_TEAM,
};

export const MODEL_STORAGE_KEY = "leadcortex_model_config";
export const API_KEYS_STORAGE_KEY = "leadcortex_api_keys";

export const PROVIDER_CONSOLES: Record<
  ApiProvider,
  { label: string; url: string; placeholder: string }
> = {
  anthropic: {
    label: "Console Anthropic",
    url: "https://console.anthropic.com/settings/keys",
    placeholder: "sk-ant-…",
  },
  openai: {
    label: "Plateforme OpenAI",
    url: "https://platform.openai.com/api-keys",
    placeholder: "sk-…",
  },
  google: {
    label: "Google AI Studio",
    url: "https://aistudio.google.com/app/apikey",
    placeholder: "AIza…",
  },
  perplexity: {
    label: "Paramètres Perplexity",
    url: "https://www.perplexity.ai/settings/api",
    placeholder: "pplx-…",
  },
  deepseek: {
    label: "Plateforme DeepSeek",
    url: "https://platform.deepseek.com/api_keys",
    placeholder: "sk-…",
  },
  mistral: {
    label: "Console Mistral",
    url: "https://console.mistral.ai/api-keys",
    placeholder: "Collez votre clé",
  },
  groq: {
    label: "Console Groq",
    url: "https://console.groq.com/keys",
    placeholder: "gsk_…",
  },
};

export function getKeyStatus(key: StoredApiKey): ApiKeyStatus {
  return key.status ?? "active";
}

export function isKeyUsable(key: StoredApiKey): boolean {
  return getKeyStatus(key) === "active";
}

export function keyLast4(key: StoredApiKey): string {
  return key.last4;
}

export function usableProviders(keys: StoredApiKey[]): Set<ApiProvider> {
  return new Set(keys.filter(isKeyUsable).map((k) => k.provider));
}

/** Anciennes clés gardées en clair dans le navigateur (avant le stockage serveur). */
export type LegacyApiKey = { provider: ApiProvider; apiKey: string; label?: string };

export function loadLegacyApiKeys(): LegacyApiKey[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(API_KEYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((value): LegacyApiKey[] => {
      if (!value || typeof value !== "object") return [];
      const v = value as Record<string, unknown>;
      if (typeof v.provider !== "string" || typeof v.apiKey !== "string" || !v.apiKey) return [];
      if (v.status === "revoked") return [];
      return [
        {
          provider: v.provider as ApiProvider,
          apiKey: v.apiKey,
          label: typeof v.label === "string" ? v.label : undefined,
        },
      ];
    });
  } catch {
    return [];
  }
}

export function clearLegacyApiKeys(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(API_KEYS_STORAGE_KEY);
  } catch {
  }
}

export function isModelConfig(value: unknown): value is ModelConfig {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<ModelConfig>;
  return (
    (v.type === "app" || v.type === "user-key") &&
    !!v.team &&
    typeof v.team === "object" &&
    typeof (v.team as TeamConfig).research === "string" &&
    typeof (v.team as TeamConfig).work === "string"
  );
}
