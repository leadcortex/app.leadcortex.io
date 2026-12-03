// frontend/hooks/use-api-keys.ts

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  API_KEYS_STORAGE_KEY,
  getKeyStatus,
  isKeyUsable,
  loadApiKeys,
  saveApiKeys,
  usableProviders,
  type ApiKeyStatus,
  type ApiProvider,
  type StoredApiKey,
} from "@/components/ai-assistant/model-selector-types";

import { deleteApiKey, saveApiKey } from "@server/onboarding/onboarding.functions";

const KEYS_CHANGED_EVENT = "lc:api-keys-changed";

/** Nom du fournisseur côté serveur (table user_api_keys), utilisé par l'assistant IA. */
type ServerProvider =
  "Anthropic" | "OpenAI" | "Google Gemini" | "Mistral AI" | "Groq" | "Perplexity" | "DeepSeek";

const SERVER_PROVIDER: Record<ApiProvider, ServerProvider> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google Gemini",
  mistral: "Mistral AI",
  groq: "Groq",
  perplexity: "Perplexity",
  deepseek: "DeepSeek",
};

/**
 * Recopie sur le serveur (chiffrée) la clé active la plus récente de chaque
 * fournisseur, et retire celles qui n'ont plus de clé active : c'est ce que
 * l'assistant IA utilise.
 */
async function syncServerKeys(before: StoredApiKey[], after: StoredApiKey[]) {
  const activeKey = (list: StoredApiKey[], provider: ApiProvider) =>
    list
      .filter((k) => k.provider === provider && getKeyStatus(k) === "active" && k.apiKey)
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0]?.apiKey ?? null;
  const providers = new Set([...before, ...after].map((k) => k.provider));
  for (const provider of providers) {
    const previous = activeKey(before, provider);
    const next = activeKey(after, provider);
    if (previous === next) continue;
    const name = SERVER_PROVIDER[provider] as ServerProvider;
    try {
      if (next) await saveApiKey({ data: { provider: name, apiKey: next } });
      else await deleteApiKey({ data: { provider: name } });
    } catch {
      toast.error("La clé n'a pas pu être enregistrée sur le serveur.", {
        description: "L'assistant IA ne pourra pas l'utiliser. Réessaie dans un instant.",
      });
    }
  }
}
const MAX_REVOKED_HISTORY = 10;

export type NewApiKeyInput = {
  provider: ApiProvider;
  apiKey: string;
  label?: string;
};

function makeId() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function revokeOne(k: StoredApiKey): StoredApiKey {
  if (getKeyStatus(k) === "revoked") return k;
  return {
    ...k,
    apiKey: "",
    status: "revoked",
    revokedAt: Date.now(),
    hint: k.apiKey.slice(-4) || k.hint,
  };
}

function trimHistory(list: StoredApiKey[]): StoredApiKey[] {
  const revoked = list
    .filter((k) => getKeyStatus(k) === "revoked")
    .sort((a, b) => (b.revokedAt ?? 0) - (a.revokedAt ?? 0));
  const keep = new Set(revoked.slice(0, MAX_REVOKED_HISTORY).map((k) => k.id));
  return list.filter((k) => getKeyStatus(k) !== "revoked" || keep.has(k.id));
}

export function useApiKeys() {
  const [keys, setKeys] = useState<StoredApiKey[]>(() => loadApiKeys());

  useEffect(() => {
    const refresh = () => setKeys(loadApiKeys());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === API_KEYS_STORAGE_KEY) refresh();
    };
    window.addEventListener(KEYS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(KEYS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const commit = useCallback((updater: (current: StoredApiKey[]) => StoredApiKey[]) => {
    const before = loadApiKeys();
    const next = updater(before);
    void syncServerKeys(before, next);
    saveApiKeys(next);
    setKeys(next);
    window.dispatchEvent(new Event(KEYS_CHANGED_EVENT));
  }, []);

  const addKey = useCallback(
    (input: NewApiKeyInput) => {
      commit((cur) => [
        ...cur,
        {
          id: makeId(),
          provider: input.provider,
          apiKey: input.apiKey.trim(),
          label: input.label?.trim() || undefined,
          status: "active",
          createdAt: Date.now(),
        },
      ]);
    },
    [commit],
  );

  const replaceKey = useCallback(
    (id: string, input: { apiKey: string; label?: string }) => {
      commit((cur) =>
        cur.map((k) =>
          k.id === id
            ? {
                ...k,
                apiKey: input.apiKey.trim(),
                label: input.label?.trim() || undefined,
                status: "active" as ApiKeyStatus,
                createdAt: Date.now(),
                lastUsedAt: undefined,
                revokedAt: undefined,
                hint: undefined,
              }
            : k,
        ),
      );
    },
    [commit],
  );

  const setStatus = useCallback(
    (id: string, status: Exclude<ApiKeyStatus, "revoked">) => {
      commit((cur) => cur.map((k) => (k.id === id ? { ...k, status } : k)));
    },
    [commit],
  );

  const revokeKey = useCallback(
    (id: string) => {
      commit((cur) => trimHistory(cur.map((k) => (k.id === id ? revokeOne(k) : k))));
    },
    [commit],
  );

  const revokeAll = useCallback(() => {
    commit((cur) => trimHistory(cur.map(revokeOne)));
  }, [commit]);

  const forgetKey = useCallback(
    (id: string) => {
      commit((cur) => cur.filter((k) => k.id !== id));
    },
    [commit],
  );

  const clearHistory = useCallback(() => {
    commit((cur) => cur.filter((k) => getKeyStatus(k) !== "revoked"));
  }, [commit]);

  const derived = useMemo(() => {
    const live = keys.filter((k) => getKeyStatus(k) !== "revoked");
    const revoked = keys
      .filter((k) => getKeyStatus(k) === "revoked")
      .sort((a, b) => (b.revokedAt ?? 0) - (a.revokedAt ?? 0));
    return {
      live,
      revoked,
      activeCount: keys.filter(isKeyUsable).length,
      pausedCount: live.filter((k) => getKeyStatus(k) === "paused").length,
      providers: usableProviders(keys),
    };
  }, [keys]);

  return {
    keys,
    liveKeys: derived.live,
    revokedKeys: derived.revoked,
    activeCount: derived.activeCount,
    pausedCount: derived.pausedCount,
    usableProviders: derived.providers,
    hasUsableKey: derived.activeCount > 0,
    addKey,
    replaceKey,
    setStatus,
    revokeKey,
    revokeAll,
    forgetKey,
    clearHistory,
  };
}
