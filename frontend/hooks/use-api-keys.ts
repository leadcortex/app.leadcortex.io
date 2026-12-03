// frontend/hooks/use-api-keys.ts
//
// Les clés API vivent seulement sur le serveur (chiffrées). Le navigateur n'en
// connaît que le fournisseur et les 4 derniers caractères.

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ApiProvider } from "@/components/ai-assistant/model-selector-types";
import { SERVER_PROVIDER } from "@/lib/ai/api-key-providers";
import { migrateLocalApiKeys } from "@/lib/ai/migrate-local-api-keys";
import { deleteApiKey, listApiKeys, saveApiKey } from "@server/onboarding/onboarding.functions";
import type { ApiKeySummary } from "@server/onboarding/onboarding.server";

const QUERY_KEY = ["api-keys"];

export type SavedApiKey = { provider: ApiProvider; last4: string };

function toSaved(list: ApiKeySummary[]): SavedApiKey[] {
  const ids = Object.keys(SERVER_PROVIDER) as ApiProvider[];
  return list.flatMap(({ provider, last4 }) => {
    const id = ids.find((p) => SERVER_PROVIDER[p] === provider);
    return id ? [{ provider: id, last4 }] : [];
  });
}

async function loadKeys() {
  // La migration passe avant la liste : tant qu'elle échoue, rien à révoquer,
  // sinon la copie locale remettrait la clé au chargement suivant.
  await migrateLocalApiKeys();
  return toSaved(await listApiKeys());
}

export function useApiKeys() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: loadKeys, staleTime: 60_000 });
  const keys = useMemo(() => query.data ?? [], [query.data]);
  const usableProviders = useMemo(() => new Set(keys.map((k) => k.provider)), [keys]);

  /** Ajoute ou remplace la clé du fournisseur. Lève une erreur si le serveur refuse. */
  const saveKey = async (provider: ApiProvider, apiKey: string) => {
    const state = await saveApiKey({
      data: { provider: SERVER_PROVIDER[provider], apiKey: apiKey.trim() },
    });
    queryClient.setQueryData(QUERY_KEY, toSaved(state.keys));
  };

  const revokeKeys = async (providers: ApiProvider[]) => {
    try {
      for (const provider of providers) {
        const state = await deleteApiKey({ data: { provider: SERVER_PROVIDER[provider] } });
        queryClient.setQueryData(QUERY_KEY, toSaved(state.keys));
      }
      return true;
    } catch {
      toast.error("La révocation a échoué.", { description: "Réessayez dans un instant." });
      return false;
    }
  };

  return {
    keys,
    usableProviders,
    hasUsableKey: keys.length > 0,
    /** Faux tant que la liste du serveur n'est pas connue : ne rien en déduire avant. */
    isReady: query.data !== undefined,
    isError: query.isError,
    reload: () => void query.refetch(),
    saveKey,
    revokeKeys,
  };
}
