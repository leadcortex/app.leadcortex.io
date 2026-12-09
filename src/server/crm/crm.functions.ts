// src/server/crm/crm.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import {
  createDealForRequest,
  createTaskForRequest,
  deleteDealForRequest,
  deleteTaskForRequest,
  listDealsForRequest,
  listTasksForRequest,
  parseCreateDeal,
  parseCreateTask,
  parseDealId,
  parseTaskId,
  parseUpdateDeal,
  parseUpdateTask,
  updateDealForRequest,
  updateTaskForRequest,
} from "./crm.server";

export const listTasks = createServerFn({ method: "GET" }).handler(async () =>
  listTasksForRequest(getRequest()),
);

export const createTask = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCreateTask(data))
  .handler(async ({ data }) => createTaskForRequest(getRequest(), data));

export const updateTask = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUpdateTask(data))
  .handler(async ({ data }) => updateTaskForRequest(getRequest(), data));

export const deleteTask = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseTaskId(data))
  .handler(async ({ data }) => deleteTaskForRequest(getRequest(), data));

export const listDeals = createServerFn({ method: "GET" }).handler(async () =>
  listDealsForRequest(getRequest()),
);

export const createDeal = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseCreateDeal(data))
  .handler(async ({ data }) => createDealForRequest(getRequest(), data));

export const updateDeal = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseUpdateDeal(data))
  .handler(async ({ data }) => updateDealForRequest(getRequest(), data));

export const deleteDeal = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseDealId(data))
  .handler(async ({ data }) => deleteDealForRequest(getRequest(), data));
