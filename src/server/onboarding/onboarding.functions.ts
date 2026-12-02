// src/server/onboarding/onboarding.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  deleteApiKeyForRequest,
  getOnboardingForRequest,
  parseDeleteApiKey,
  parseSaveApiKey,
  parseSaveOnboarding,
  saveApiKeyForRequest,
  saveOnboardingForRequest,
} from "./onboarding.server";

export const getOnboarding = createServerFn({ method: "GET" }).handler(async () =>
  getOnboardingForRequest(getRequest()),
);

export const saveOnboarding = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseSaveOnboarding(data))
  .handler(async ({ data }) => saveOnboardingForRequest(getRequest(), data));

export const deleteApiKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseDeleteApiKey(data))
  .handler(async ({ data }) => deleteApiKeyForRequest(getRequest(), data));

export const saveApiKey = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseSaveApiKey(data))
  .handler(async ({ data }) => saveApiKeyForRequest(getRequest(), data));
