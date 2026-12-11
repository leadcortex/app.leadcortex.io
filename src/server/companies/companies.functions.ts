// src/server/companies/companies.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  createCompanyForRequest,
  deleteCompanyForRequest,
  getCompanyForRequest,
  listCompaniesForRequest,
  parseCompanyId,
  parseCreateCompany,
  parseListCompanies,
  parseUpdateCompany,
  syncCompaniesFromProspectsForRequest,
  updateCompanyForRequest,
} from "./companies.server";

export const syncCompaniesFromProspects = createServerFn({ method: "POST" }).handler(async () =>
  syncCompaniesFromProspectsForRequest(getRequest()),
);

export const listCompanies = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseListCompanies(data))
  .handler(async ({ data }) => listCompaniesForRequest(getRequest(), data));

export const getCompany = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseCompanyId(data))
  .handler(async ({ data }) => getCompanyForRequest(getRequest(), data));

export const createCompany = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCreateCompany(data))
  .handler(async ({ data }) => createCompanyForRequest(getRequest(), data));

export const updateCompany = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUpdateCompany(data))
  .handler(async ({ data }) => updateCompanyForRequest(getRequest(), data));

export const deleteCompany = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCompanyId(data))
  .handler(async ({ data }) => deleteCompanyForRequest(getRequest(), data));
