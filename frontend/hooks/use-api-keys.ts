// frontend/hooks/use-api-keys.ts
//
// Clés API des fournisseurs IA de l'utilisateur. Les clés sont vérifiées,
// chiffrées et enregistrées côté serveur ; le navigateur ne garde qu'une liste
// masquée (fournisseur, nom, 4 derniers caractères, statut).
//
// L'état est partagé entre tous les composants (une seule requête réseau) et
// rechargé après chaque modification.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import {
  addApiKey,
  clearRevokedApiKeys,
  forgetApiKey,
  listApiKeys,
  replaceApiKey,
  revokeAllApiKeys,
  revokeApiKey,
  setApiKeyStatus,
  testApiKey,
  type ApiKeyDto,
  type ApiKeyMutationResult,
} from "@server/ai/api-keys.functions";
import {
  clearLegacyApiKeys,
  getKeyStatus,
  isKeyUsable,
  loadLegacyApiKeys,
  usableProviders,
  type ApiProvider,
  type StoredApiKey,
} from "@/components/ai-assistant/model-selector-types";

export type NewApiKeyInput = {
  provider: ApiProvider;
  apiKey: string;
  label?: string;
};

type State = {
  keys: StoredApiKey[];
  loaded: boolean;
  loading: boolean;
  encryptionReady: boolean;
  error: string | null;
};

let state: State = {
  keys: [],
  loaded: false,
  loading: false,
  encryptionReady: true,
  error: null,
};
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;
let legacyMigrated = false;

const SERVER_SNAPSHOT: State = state;

function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function toStored(dto: ApiKeyDto): StoredApiKey {
  return { ...dto, label: dto.label ?? undefined };
}

export function errorMessage(error: unknown, fallback = "Une erreur est survenue."): string {
  if (error instanceof Error && error.message) {
    // Les erreurs de validation zod arrivent sous forme de JSON : on garde le
    // premier message lisible.
    try {
      const parsed = JSON.parse(error.message) as { message?: string }[];
      if (Array.isArray(parsed) && parsed[0]?.message) return parsed[0].message;
    } catch {
      // Message simple, pas du JSON.
    }
    return error.message;
  }
  return fallback;
}

/**
 * Anciennes versions : les clés étaient gardées en clair dans le navigateur.
 * On les envoie au serveur (vérifiées puis chiffrées) et on les efface du
 * navigateur, qu'elles soient acceptées ou non.
 */
async function migrateLegacyKeys(): Promise<string[]> {
  if (legacyMigrated) return [];
  legacyMigrated = true;
  const legacy = loadLegacyApiKeys();
  if (legacy.length === 0) return [];
  const rejected: string[] = [];
  for (const key of legacy.slice(0, 20)) {
    try {
      const result = await addApiKey({
        data: { provider: key.provider, apiKey: key.apiKey, label: key.label },
      });
      if (!result.ok) rejected.push(key.provider);
    } catch {
      rejected.push(key.provider);
    }
  }
  clearLegacyApiKeys();
  return rejected;
}

export function refreshApiKeys(): Promise<void> {
  if (inflight) return inflight;
  setState({ loading: true });
  inflight = (async () => {
    try {
      const snapshot = await listApiKeys();
      setState({
        keys: snapshot.keys.map(toStored),
        encryptionReady: snapshot.encryptionReady,
        loaded: true,
        error: null,
      });
      if (snapshot.encryptionReady && loadLegacyApiKeys().length > 0) {
        const rejected = await migrateLegacyKeys();
        const after = await listApiKeys();
        setState({ keys: after.keys.map(toStored) });
        if (rejected.length > 0) {
          const { toast } = await import("sonner");
          toast.warning("Certaines anciennes clés n'ont pas été reprises", {
            description:
              "Elles ont été refusées par le fournisseur et retirées de ce navigateur. Ajoutez-les à nouveau si besoin.",
          });
        }
      }
    } catch (error) {
      setState({ loaded: true, error: errorMessage(error, "Impossible de charger vos clés.") });
    } finally {
      inflight = null;
      setState({ loading: false });
    }
  })();
  return inflight;
}

async function run(action: () => Promise<ApiKeyMutationResult>): Promise<{ warning?: string }> {
  let result: ApiKeyMutationResult;
  try {
    result = await action();
  } catch (error) {
    throw new Error(errorMessage(error));
  }
  await refreshApiKeys();
  if (!result.ok) throw new Error(result.error);
  return { warning: result.warning };
}

export function useApiKeys() {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_SNAPSHOT,
  );

  useEffect(() => {
    if (!state.loaded && !inflight) void refreshApiKeys();
  }, []);

  const addKey = useCallback(
    (input: NewApiKeyInput) =>
      run(() =>
        addApiKey({
          data: { provider: input.provider, apiKey: input.apiKey.trim(), label: input.label },
        }),
      ),
    [],
  );

  const replaceKey = useCallback(
    (id: string, input: { apiKey: string; label?: string }) =>
      run(() => replaceApiKey({ data: { id, apiKey: input.apiKey.trim(), label: input.label } })),
    [],
  );

  const setStatus = useCallback(
    (id: string, status: "active" | "paused") =>
      run(() => setApiKeyStatus({ data: { id, status } })),
    [],
  );

  const testKey = useCallback((id: string) => run(() => testApiKey({ data: { id } })), []);
  const revokeKey = useCallback((id: string) => run(() => revokeApiKey({ data: { id } })), []);
  const revokeAll = useCallback(() => run(() => revokeAllApiKeys()), []);
  const forgetKey = useCallback((id: string) => run(() => forgetApiKey({ data: { id } })), []);
  const clearHistory = useCallback(() => run(() => clearRevokedApiKeys()), []);

  const derived = useMemo(() => {
    const keys = snapshot.keys;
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
  }, [snapshot.keys]);

  return {
    keys: snapshot.keys,
    loaded: snapshot.loaded,
    loading: snapshot.loading,
    loadError: snapshot.error,
    encryptionReady: snapshot.encryptionReady,
    liveKeys: derived.live,
    revokedKeys: derived.revoked,
    activeCount: derived.activeCount,
    pausedCount: derived.pausedCount,
    usableProviders: derived.providers,
    hasUsableKey: derived.activeCount > 0,
    refresh: refreshApiKeys,
    addKey,
    replaceKey,
    setStatus,
    testKey,
    revokeKey,
    revokeAll,
    forgetKey,
    clearHistory,
  };
}
