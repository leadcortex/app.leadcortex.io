// frontend/lib/ai/api-key-providers.ts

import type { ApiProvider } from "@/components/ai-assistant/model-selector-types";
import type { OnboardingProvider } from "@server/onboarding/onboarding.server";

/** Nom du fournisseur côté serveur (table user_api_keys). */
export const SERVER_PROVIDER: Record<ApiProvider, OnboardingProvider> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google Gemini",
  mistral: "Mistral AI",
  groq: "Groq",
  perplexity: "Perplexity",
  deepseek: "DeepSeek",
};

/** Même format que le serveur : 8 à 512 caractères, sans espace ni accent. */
export const API_KEY_FORMAT = /^[\x21-\x7E]{8,512}$/;
