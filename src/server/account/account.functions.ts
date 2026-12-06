// src/server/account/account.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  getPreferencesForRequest,
  parsePreferencesPatch,
  updatePreferencesForRequest,
} from "./preferences.server";
import {
  deleteAccountForRequest,
  exportUserDataForRequest,
  parseDeleteAccount,
} from "./privacy.server";

export const getPreferences = createServerFn({ method: "GET" }).handler(async () =>
  getPreferencesForRequest(getRequest()),
);

export const updatePreferences = createServerFn({ method: "POST" })
  .validator((data: unknown) => parsePreferencesPatch(data))
  .handler(async ({ data }) => updatePreferencesForRequest(getRequest(), data));

export const exportMyData = createServerFn({ method: "POST" }).handler(async () =>
  exportUserDataForRequest(getRequest()),
);

// Résilie d'abord l'abonnement Stripe (immédiatement), puis supprime les données.
export const deleteMyAccount = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseDeleteAccount(data))
  .handler(async () => deleteAccountForRequest(getRequest()));
