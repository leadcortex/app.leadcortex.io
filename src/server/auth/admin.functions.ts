// src/server/auth/admin.functions.ts

import { isNotFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";

import {
  adminStepUpForRequest,
  getAdminOverviewForRequest,
  getAdminStatusForRequest,
  grantComplimentaryForRequest,
  listAdminJournalForRequest,
  listComplimentaryForRequest,
  revokeComplimentaryForRequest,
} from "./admin.server";

// Refus admin : vrai statut 404, comme une fonction qui n'existe pas.
async function asNotFound<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isNotFound(error)) setResponseStatus(404);
    throw error;
  }
}

export const getAdminStatus = createServerFn({ method: "GET" }).handler(async () =>
  asNotFound(() => getAdminStatusForRequest(getRequest())),
);

export const adminStepUp = createServerFn({ method: "POST" })
  .validator((data: unknown) => data)
  .handler(async ({ data }) => asNotFound(() => adminStepUpForRequest(getRequest(), data)));

export const getAdminOverview = createServerFn({ method: "POST" }).handler(async () =>
  asNotFound(() => getAdminOverviewForRequest(getRequest())),
);

export const listComplimentaryAccess = createServerFn({ method: "POST" }).handler(async () =>
  asNotFound(() => listComplimentaryForRequest(getRequest())),
);

export const listAdminJournal = createServerFn({ method: "POST" }).handler(async () =>
  asNotFound(() => listAdminJournalForRequest(getRequest())),
);

export const grantComplimentaryAccess = createServerFn({ method: "POST" })
  .validator((data: unknown) => data)
  .handler(async ({ data }) => asNotFound(() => grantComplimentaryForRequest(getRequest(), data)));

export const revokeComplimentaryAccess = createServerFn({ method: "POST" })
  .validator((data: unknown) => data)
  .handler(async ({ data }) => asNotFound(() => revokeComplimentaryForRequest(getRequest(), data)));
