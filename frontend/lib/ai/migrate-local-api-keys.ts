// frontend/lib/ai/migrate-local-api-keys.ts
//
// Les anciennes versions gardaient les clés en clair dans localStorage. Elles
// sont envoyées une dernière fois au serveur (chiffrées), puis effacées.

import { LEGACY_API_KEYS_STORAGE_KEY } from "@/components/ai-assistant/model-selector-types";
import { listApiKeys, saveApiKey } from "@server/onboarding/onboarding.functions";
import { API_KEY_FORMAT, SERVER_PROVIDER } from "./api-key-providers";

type LegacyKey = { provider?: unknown; apiKey?: unknown; status?: unknown; createdAt?: unknown };

/** La clé active la plus récente de chaque fournisseur ; les clés en pause ou révoquées sont ignorées. */
function activeKeys(raw: string) {
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const usable = (list as (LegacyKey | null)[])
    .flatMap((k) => {
      if (!k || (k.status !== undefined && k.status !== "active")) return [];
      const apiKey = typeof k.apiKey === "string" ? k.apiKey.trim() : "";
      const provider = Object.entries(SERVER_PROVIDER).find(([id]) => id === k.provider)?.[1];
      return provider && API_KEY_FORMAT.test(apiKey)
        ? [{ provider, apiKey, createdAt: Number(k.createdAt) || 0 }]
        : [];
    })
    .sort((a, b) => a.createdAt - b.createdAt);
  return [...new Map(usable.map((k) => [k.provider, k])).values()];
}

/** En cas d'échec, lève une erreur et garde les anciennes clés pour réessayer. */
export async function migrateLocalApiKeys(): Promise<void> {
  const raw = window.localStorage.getItem(LEGACY_API_KEYS_STORAGE_KEY);
  if (raw === null) return;
  const local = activeKeys(raw);
  if (local.length) {
    // Une clé déjà sur le serveur n'est jamais remplacée par une copie locale.
    const known = new Set((await listApiKeys()).map((k) => k.provider));
    for (const { provider, apiKey } of local) {
      if (!known.has(provider)) await saveApiKey({ data: { provider, apiKey } });
    }
  }
  window.localStorage.removeItem(LEGACY_API_KEYS_STORAGE_KEY);
}
