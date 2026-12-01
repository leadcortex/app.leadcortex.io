// src/server/prospects/prospects.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  createLeadForRequest,
  deleteLeadForRequest,
  getLeadForRequest,
  listLeadsForRequest,
  parseCreateLead,
  parseLeadId,
  parseListLeads,
  parseUpdateLead,
  updateLeadForRequest,
} from "./prospects.server";

export const listLeads = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseListLeads(data))
  .handler(async ({ data }) => listLeadsForRequest(getRequest(), data));

export const getLead = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseLeadId(data))
  .handler(async ({ data }) => getLeadForRequest(getRequest(), data));

export const createLead = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCreateLead(data))
  .handler(async ({ data }) => createLeadForRequest(getRequest(), data));

export const updateLead = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUpdateLead(data))
  .handler(async ({ data }) => updateLeadForRequest(getRequest(), data));

export const deleteLead = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadId(data))
  .handler(async ({ data }) => deleteLeadForRequest(getRequest(), data));
