// frontend/lib/settings/preferences-sync.ts
//
// Synchronise les préférences de l'utilisateur (thème, disposition,
// notifications, réglages de l'assistant, colonnes des tableaux, réglages des
// panneaux Paramètres…) entre le navigateur et la base.
//
//  1. À l'ouverture de l'espace /app : les préférences du compte sont
//     chargées et écrites dans le navigateur AVANT l'affichage, pour que chaque
//     composant démarre avec les bonnes valeurs. Les préférences locales qui
//     n'existent pas encore en base y sont envoyées (reprise des anciennes
//     versions, uniquement si ce navigateur appartient au même compte).
//  2. Ensuite, toute écriture d'une clé autorisée dans localStorage est
//     envoyée en arrière-plan (regroupée, avec nouvelles tentatives).
//
// Seules les clés de la liste blanche (settings-keys.ts) sont concernées.

import { useEffect, useState } from "react";

import { loadUserSettings, syncUserSettings } from "@server/settings/settings.functions";
import {
  MAX_SETTING_VALUE_BYTES,
  MAX_SETTINGS_PER_SYNC,
  SETTINGS_PREFIX,
  isSyncedSettingKey,
} from "@server/settings/settings-keys";

import { SETTINGS_CHANGED_EVENT } from "./user-setting";

const OWNER_KEY = "lc.prefs.owner";
const DEBOUNCE_MS = 1_000;
const RETRY_DELAYS_MS = [3_000, 10_000, 30_000, 60_000];
const READY_TIMEOUT_MS = 5_000;

let phase: "idle" | "pulling" | "synced" | "local" = "idle";
let pullPromise: Promise<void> | null = null;
let watching = false;
let applyingRemote = false;
const dirty = new Set<string>();
let timer: number | undefined;
let retryIndex = 0;
let flushing = false;

function localSyncedKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && isSyncedSettingKey(key)) keys.push(key);
    }
  } catch {
    // Stockage indisponible (navigation privée stricte).
  }
  return keys;
}

function fitsLimit(value: string): boolean {
  return new TextEncoder().encode(value).byteLength <= MAX_SETTING_VALUE_BYTES;
}

function notify(key: string, newValue: string | null) {
  try {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
  } catch {
    // Navigateur sans constructeur StorageEvent : rien à notifier.
  }
  if (key.startsWith(SETTINGS_PREFIX)) {
    window.dispatchEvent(new CustomEvent(SETTINGS_CHANGED_EVENT, { detail: key }));
  }
}

function schedule(key: string) {
  if (phase !== "synced") return;
  dirty.add(key);
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void flush(), DEBOUNCE_MS);
}

async function flush(): Promise<void> {
  if (flushing || dirty.size === 0 || phase !== "synced") return;
  flushing = true;
  const keys = [...dirty];
  dirty.clear();
  try {
    for (let i = 0; i < keys.length; i += MAX_SETTINGS_PER_SYNC) {
      const chunk = keys.slice(i, i + MAX_SETTINGS_PER_SYNC);
      const set: { key: string; value: string }[] = [];
      const remove: string[] = [];
      for (const key of chunk) {
        const value = window.localStorage.getItem(key);
        if (value === null) remove.push(key);
        else if (fitsLimit(value)) set.push({ key, value });
      }
      if (set.length > 0 || remove.length > 0) {
        await syncUserSettings({ data: { set, remove } });
      }
    }
    retryIndex = 0;
  } catch {
    keys.forEach((k) => dirty.add(k));
    const delay = RETRY_DELAYS_MS[Math.min(retryIndex, RETRY_DELAYS_MS.length - 1)];
    retryIndex += 1;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), delay);
  } finally {
    flushing = false;
  }
}

/** Intercepte les écritures localStorage pour repérer les préférences modifiées. */
function startWatching() {
  if (watching || typeof Storage === "undefined") return;
  watching = true;
  const proto = Storage.prototype;
  const originalSet = proto.setItem;
  const originalRemove = proto.removeItem;
  proto.setItem = function setItem(this: Storage, key: string, value: string) {
    originalSet.call(this, key, value);
    if (!applyingRemote && this === window.localStorage && isSyncedSettingKey(key)) schedule(key);
  };
  proto.removeItem = function removeItem(this: Storage, key: string) {
    originalRemove.call(this, key);
    if (!applyingRemote && this === window.localStorage && isSyncedSettingKey(key)) schedule(key);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush();
  });
}

async function pull(): Promise<void> {
  phase = "pulling";
  try {
    const snapshot = await loadUserSettings();
    const storage = window.localStorage;
    const previousOwner = storage.getItem(OWNER_KEY);
    const sameOwner = previousOwner === null || previousOwner === snapshot.ownerId;

    applyingRemote = true;
    try {
      if (!sameOwner) {
        // Ce navigateur contient les préférences d'un autre compte : on les
        // retire au lieu de les mélanger avec celles de l'utilisateur actuel.
        for (const key of localSyncedKeys()) {
          if (!(key in snapshot.values)) {
            storage.removeItem(key);
            notify(key, null);
          }
        }
      }
      for (const [key, value] of Object.entries(snapshot.values)) {
        if (!isSyncedSettingKey(key)) continue;
        if (storage.getItem(key) !== value) {
          storage.setItem(key, value);
          notify(key, value);
        }
      }
      storage.setItem(OWNER_KEY, snapshot.ownerId);
    } finally {
      applyingRemote = false;
    }

    phase = "synced";
    // Préférences locales absentes du compte : on les enregistre (reprise).
    if (sameOwner) {
      for (const key of localSyncedKeys()) {
        if (!(key in snapshot.values)) dirty.add(key);
      }
      if (dirty.size > 0) void flush();
    }
  } catch {
    // Hors connexion ou serveur indisponible : l'app fonctionne avec les
    // préférences locales, sans écraser celles du compte.
    phase = "local";
  }
}

export function startPreferencesSync(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!pullPromise) {
    startWatching();
    pullPromise = pull();
  }
  return pullPromise;
}

/** Préférences prêtes (chargées, ou délai dépassé) : l'espace peut s'afficher. */
export function usePreferencesSync(): boolean {
  const [ready, setReady] = useState(phase === "synced" || phase === "local");
  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    const timeout = window.setTimeout(() => !cancelled && setReady(true), READY_TIMEOUT_MS);
    void startPreferencesSync().finally(() => {
      window.clearTimeout(timeout);
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [ready]);
  return ready;
}
