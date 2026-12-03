// src/server/prospects/prospects.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  createActivityForRequest,
  deleteActivityForRequest,
  listActivitiesForRequest,
  parseActivityId,
  parseCreateActivity,
  parseListActivities,
  parseUpdateActivity,
  updateActivityForRequest,
} from "./prospect-activities.server";
import {
  bulkUpdateLeadsForRequest,
  createLeadForRequest,
  deleteLeadForRequest,
  getLeadForRequest,
  importLeadsForRequest,
  listLeadsForRequest,
  parseBulkUpdateLeads,
  parseCreateLead,
  parseImportLeads,
  parseLeadId,
  parseLeadIds,
  parseListLeads,
  parseUpdateLead,
  purgeLeadsForRequest,
  restoreLeadsForRequest,
  trashLeadsForRequest,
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

export const importLeads = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseImportLeads(data))
  .handler(async ({ data }) => importLeadsForRequest(getRequest(), data));

export const updateLead = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUpdateLead(data))
  .handler(async ({ data }) => updateLeadForRequest(getRequest(), data));

export const bulkUpdateLeads = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseBulkUpdateLeads(data))
  .handler(async ({ data }) => bulkUpdateLeadsForRequest(getRequest(), data));

export const deleteLead = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadId(data))
  .handler(async ({ data }) => deleteLeadForRequest(getRequest(), data));

export const trashLeads = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadIds(data))
  .handler(async ({ data }) => trashLeadsForRequest(getRequest(), data));

export const restoreLeads = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadIds(data))
  .handler(async ({ data }) => restoreLeadsForRequest(getRequest(), data));

export const purgeLeads = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadIds(data))
  .handler(async ({ data }) => purgeLeadsForRequest(getRequest(), data));

export const listLeadActivities = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseListActivities(data))
  .handler(async ({ data }) => listActivitiesForRequest(getRequest(), data));

export const createLeadActivity = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCreateActivity(data))
  .handler(async ({ data }) => createActivityForRequest(getRequest(), data));

export const updateLeadActivity = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUpdateActivity(data))
  .handler(async ({ data }) => updateActivityForRequest(getRequest(), data));

export const deleteLeadActivity = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseActivityId(data))
  .handler(async ({ data }) => deleteActivityForRequest(getRequest(), data));
