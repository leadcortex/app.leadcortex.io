// src/server/ai/provider-verify.server.ts
//
// Vérifie une clé API auprès du fournisseur IA par un vrai appel HTTPS, avant
// tout enregistrement. Les adresses sont fixes (aucune URL fournie par
// l'utilisateur : pas de SSRF), les redirections sont refusées et chaque appel
// est limité dans le temps. La clé n'apparaît jamais dans les journaux ni dans
// les messages d'erreur.

import type { AiProvider } from "../db/auth-schema";

export type VerifyResult =
  | { ok: true; warning?: string }
  | { ok: false; reason: "invalid" | "forbidden" | "unreachable" | "format"; message: string };

type Probe = { url: string; init: RequestInit };

const TIMEOUT_MS = 10_000;

// Formats attendus : contrôle rapide avant l'appel réseau. Volontairement
// tolérants, les fournisseurs faisant évoluer leurs préfixes.
const KEY_FORMATS: Record<AiProvider, RegExp> = {
  anthropic: /^sk-ant-[A-Za-z0-9_-]{20,}$/,
  openai: /^sk-[A-Za-z0-9_-]{20,}$/,
  google: /^[A-Za-z0-9_-]{30,}$/,
  perplexity: /^pplx-[A-Za-z0-9_-]{20,}$/,
  deepseek: /^sk-[A-Za-z0-9_-]{20,}$/,
  mistral: /^[A-Za-z0-9_-]{20,}$/,
  groq: /^gsk_[A-Za-z0-9_-]{20,}$/,
};

const PROVIDER_NAMES: Record<AiProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  perplexity: "Perplexity",
  deepseek: "DeepSeek",
  mistral: "Mistral",
  groq: "Groq",
};

function bearer(url: string, key: string): Probe {
  return { url, init: { method: "GET", headers: { authorization: `Bearer ${key}` } } };
}

function probeFor(provider: AiProvider, key: string): Probe {
  switch (provider) {
    case "anthropic":
      return {
        url: "https://api.anthropic.com/v1/models?limit=1",
        init: {
          method: "GET",
          headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
        },
      };
    case "openai":
      return bearer("https://api.openai.com/v1/models", key);
    case "google":
      return {
        url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
        init: { method: "GET", headers: { "x-goog-api-key": key } },
      };
    case "perplexity":
      // Perplexity n'expose pas de liste de modèles : requête minimale
      // (1 jeton). Une clé invalide est refusée avant toute facturation.
      return {
        url: "https://api.perplexity.ai/chat/completions",
        init: {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body: JSON.stringify({
            model: "sonar",
            max_tokens: 1,
            messages: [{ role: "user", content: "ping" }],
          }),
        },
      };
    case "deepseek":
      return bearer("https://api.deepseek.com/models", key);
    case "mistral":
      return bearer("https://api.mistral.ai/v1/models", key);
    case "groq":
      return bearer("https://api.groq.com/openai/v1/models", key);
  }
}

export function isPlausibleKey(provider: AiProvider, key: string): boolean {
  return KEY_FORMATS[provider].test(key);
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function verifyProviderKey(
  provider: AiProvider,
  key: string,
  fetcher: Fetcher = fetch,
): Promise<VerifyResult> {
  const name = PROVIDER_NAMES[provider];
  if (!isPlausibleKey(provider, key)) {
    return {
      ok: false,
      reason: "format",
      message: `Cette clé ne ressemble pas à une clé ${name}. Vérifiez le fournisseur choisi et collez la clé en entier.`,
    };
  }

  const { url, init } = probeFor(provider, key);
  let response: Response;
  try {
    response = await fetcher(url, {
      ...init,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return {
      ok: false,
      reason: "unreachable",
      message: `${name} ne répond pas pour le moment. Réessayez dans quelques instants.`,
    };
  }
  // On ne lit pas le corps : inutile, et il pourrait refléter la clé.
  await response.body?.cancel().catch(() => {});

  if (response.ok) return { ok: true };
  if (response.status === 401) {
    return {
      ok: false,
      reason: "invalid",
      message: `${name} a refusé cette clé : elle est invalide ou a été supprimée.`,
    };
  }
  if (response.status === 403) {
    return {
      ok: false,
      reason: "forbidden",
      message: `${name} reconnaît la clé mais lui refuse l'accès (droits ou facturation du compte).`,
    };
  }
  if (response.status === 429) {
    // Clé reconnue, mais quota ou débit atteint côté fournisseur.
    return {
      ok: true,
      warning: `Clé valide, mais ${name} signale un quota ou une limite atteinte.`,
    };
  }
  if (response.status === 400 && provider === "google") {
    // Google renvoie 400 API_KEY_INVALID pour une clé inconnue.
    return {
      ok: false,
      reason: "invalid",
      message: `${name} a refusé cette clé : elle est invalide.`,
    };
  }
  if (response.status >= 500) {
    return {
      ok: false,
      reason: "unreachable",
      message: `${name} rencontre un incident (${response.status}). Réessayez plus tard.`,
    };
  }
  return {
    ok: false,
    reason: "invalid",
    message: `${name} n'a pas accepté cette clé (code ${response.status}).`,
  };
}
