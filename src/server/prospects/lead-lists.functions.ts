// src/server/prospects/lead-lists.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  addLeadsToListForRequest,
  createLeadListForRequest,
  listLeadListsForRequest,
  parseAddLeadsToList,
  parseCreateLeadList,
  parseLeadListId,
  parseLeadListLayout,
  parseLeadListLeads,
  parseRenameLeadList,
  parseReorderLeadList,
  parseReorderLeads,
  removeLeadsFromListForRequest,
  renameLeadListForRequest,
  reorderLeadListForRequest,
  reorderLeadsForRequest,
  setLeadListLayoutForRequest,
  setLeadsLayoutForRequest,
  parseLeadsLayout,
  trashLeadListForRequest,
} from "./lead-lists.server";

export const listLeadLists = createServerFn({ method: "GET" }).handler(async () =>
  listLeadListsForRequest(getRequest()),
);

export const createLeadList = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCreateLeadList(data))
  .handler(async ({ data }) => createLeadListForRequest(getRequest(), data));

export const renameLeadList = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseRenameLeadList(data))
  .handler(async ({ data }) => renameLeadListForRequest(getRequest(), data));

export const trashLeadList = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadListId(data))
  .handler(async ({ data }) => trashLeadListForRequest(getRequest(), data));

export const addLeadsToList = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseAddLeadsToList(data))
  .handler(async ({ data }) => addLeadsToListForRequest(getRequest(), data));

export const removeLeadsFromList = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadListLeads(data))
  .handler(async ({ data }) => removeLeadsFromListForRequest(getRequest(), data));

export const reorderLeadList = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseReorderLeadList(data))
  .handler(async ({ data }) => reorderLeadListForRequest(getRequest(), data));

export const reorderLeads = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseReorderLeads(data))
  .handler(async ({ data }) => reorderLeadsForRequest(getRequest(), data));

export const setLeadListLayout = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadListLayout(data))
  .handler(async ({ data }) => setLeadListLayoutForRequest(getRequest(), data));

export const setLeadsLayout = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseLeadsLayout(data))
  .handler(async ({ data }) => setLeadsLayoutForRequest(getRequest(), data));
