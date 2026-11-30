// frontend/lib/settings/user-setting.ts
//
// Réglage persistant de l'utilisateur. La valeur est gardée dans le navigateur
// (clé `lc.settings.<nom>`) pour un affichage immédiat, puis enregistrée en base
// par la synchronisation des préférences (voir preferences-sync.ts).

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { SETTINGS_PREFIX } from "@server/settings/settings-keys";

export const SETTINGS_CHANGED_EVENT = "lc:settings-changed";

function storageKey(name: string): string {
  return `${SETTINGS_PREFIX}${name}`;
}

function read<T>(name: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey(name));
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (
      fallback !== null &&
      typeof fallback === "object" &&
      !Array.isArray(fallback) &&
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      // Fusion : une nouvelle option ajoutée plus tard garde sa valeur par défaut.
      return { ...fallback, ...(parsed as object) } as T;
    }
    if (typeof parsed !== typeof fallback || Array.isArray(parsed) !== Array.isArray(fallback)) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function writeUserSetting<T>(name: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(name), JSON.stringify(value));
  } catch {
    // Stockage plein ou bloqué : la valeur reste en mémoire pour cette page.
  }
  window.dispatchEvent(new CustomEvent(SETTINGS_CHANGED_EVENT, { detail: storageKey(name) }));
}

function subscribe(listener: () => void) {
  window.addEventListener(SETTINGS_CHANGED_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(SETTINGS_CHANGED_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * Comme useState, mais la valeur est conservée et synchronisée avec le compte.
 * `fallback` doit être stable (constante de module) pour éviter les rendus
 * inutiles.
 */
export function useUserSetting<T>(
  name: string,
  fallback: T,
): [T, (next: T | ((current: T) => T)) => void] {
  const key = storageKey(name);
  // Snapshot = texte brut (stable entre deux rendus tant que rien ne change).
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const value = useMemo(
    () => (raw === null ? fallback : read(name, fallback)),
    [raw, name, fallback],
  );

  const setValue = useCallback(
    (next: T | ((current: T) => T)) => {
      const current = read(name, fallback);
      const resolved = typeof next === "function" ? (next as (c: T) => T)(current) : next;
      writeUserSetting(name, resolved);
    },
    [name, fallback],
  );

  return [value, setValue];
}
