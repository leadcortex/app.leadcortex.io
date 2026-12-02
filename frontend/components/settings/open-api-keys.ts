// frontend/components/settings/open-api-keys.ts
// Ouvre directement la page « Mes clés API » des réglages (Capacités → Mes clés API),
// depuis n'importe où (le sélecteur de modèles de l'assistant, par exemple).

"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { useSettingsOptional } from "./settings-context";

export const API_KEYS_EVENT = "lc:open-api-keys";
let pending = false;

/** À lire par le panneau Capacités à son ouverture. */
export function consumeApiKeysRequest() {
  const p = pending;
  pending = false;
  return p;
}

export function useOpenApiKeys() {
  const settings = useSettingsOptional();
  return useCallback(() => {
    if (!settings) {
      toast.info("Ouvrez Réglages → Capacités → Mes clés API.");
      return;
    }
    pending = true;
    window.dispatchEvent(new Event(API_KEYS_EVENT));
    settings.openSettings("capabilities");
  }, [settings]);
}
