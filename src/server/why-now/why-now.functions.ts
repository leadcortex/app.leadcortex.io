// src/server/why-now/why-now.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  getSignalsForRequest,
  listCompaniesForRequest,
  parseCompanyName,
  parseSetCompanySiren,
  searchSirenForRequest,
  setSirenForRequest,
} from "./why-now.server";

export const listWhyNowCompanies = createServerFn({ method: "GET" }).handler(async () =>
  listCompaniesForRequest(getRequest()),
);

// POST : ces appels interrogent les services publics, origine vérifiée.
export const searchCompanySiren = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCompanyName(data))
  .handler(async ({ data }) => searchSirenForRequest(getRequest(), data));

export const getCompanySignals = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCompanyName(data))
  .handler(async ({ data }) => getSignalsForRequest(getRequest(), data));

export const setCompanySiren = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseSetCompanySiren(data))
  .handler(async ({ data }) => setSirenForRequest(getRequest(), data));
