// src/server/crm/crm.server.ts
// Tâches et affaires : session obligatoire, RLS via withUser, user_id filtré
// en plus dans chaque requête, création soumise au quota.

import { and, asc, count, desc, eq, type SQL } from "drizzle-orm";
import type { z } from "zod";

import { getCurrentUser } from "../auth/session.server";
import { companies, deals, prospects, tasks } from "../db/auth-schema";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { assertCreateQuota } from "../security/create-quota.server";
import {
  DEAL_MAX,
  TASK_MAX,
  createDealSchema,
  createTaskSchema,
  dealIdSchema,
  taskIdSchema,
  updateDealSchema,
  updateTaskSchema,
  type CreateDealInput,
  type CreateTaskInput,
  type CrmId,
  type DealRecord,
  type TaskRecord,
  type UpdateDealInput,
  type UpdateTaskInput,
} from "./crm.schema";

const NOT_FOUND = "Élément introuvable.";

class CrmNotFound extends Error {}
class CrmPublicError extends Error {}

function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Données invalides.");
  return result.data;
}

export const parseTaskId = (data: unknown): CrmId => parseOrRefuse(taskIdSchema, data);
export const parseCreateTask = (data: unknown): CreateTaskInput =>
  parseOrRefuse(createTaskSchema, data);
export const parseUpdateTask = (data: unknown): UpdateTaskInput =>
  parseOrRefuse(updateTaskSchema, data);
export const parseDealId = (data: unknown): CrmId => parseOrRefuse(dealIdSchema, data);
export const parseCreateDeal = (data: unknown): CreateDealInput =>
  parseOrRefuse(createDealSchema, data);
export const parseUpdateDeal = (data: unknown): UpdateDealInput =>
  parseOrRefuse(updateDealSchema, data);

async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof CrmNotFound) throw new Error(NOT_FOUND);
    if (error instanceof CrmPublicError) throw new Error(error.message);
    const code =
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause
        ? String(error.cause.code)
        : "inconnu";
    // Clé étrangère composée : prospect ou entreprise absent, ou d'un autre utilisateur.
    if (code === "23503") throw new Error("Prospect ou entreprise introuvable.");
    const kind = error instanceof Error ? error.constructor.name : typeof error;
    // Ni données, ni message SQL dans le journal.
    console.error(`CRM : échec (${kind}, code ${code}).`);
    throw new Error("L'opération a échoué.");
  }
}

function found<T>(row: T | undefined): T {
  if (!row) throw new CrmNotFound(NOT_FOUND);
  return row;
}

const iso = (value: Date | null) => (value ? value.toISOString() : null);

// ---------- Tâches ----------

async function selectTasks(tx: UserTransaction, userId: string, where?: SQL) {
  const rows = await tx
    .select({ task: tasks, contact: prospects.name })
    .from(tasks)
    .leftJoin(prospects, and(eq(prospects.id, tasks.prospectId), eq(prospects.userId, userId)))
    .where(and(eq(tasks.userId, userId), where))
    .orderBy(asc(tasks.done), asc(tasks.dueAt), desc(tasks.createdAt))
    .limit(TASK_MAX);
  return rows.map(({ task, contact }): TaskRecord => ({
    id: task.id,
    title: task.title,
    type: task.type as TaskRecord["type"],
    priority: task.priority as TaskRecord["priority"],
    status: task.status as TaskRecord["status"],
    done: task.done,
    prospectId: task.prospectId,
    contact: contact ?? "",
    dueAt: iso(task.dueAt),
    description: task.description ?? "",
    tags: task.tags,
    subtasks: task.subtasks,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  }));
}

export async function listTasksForRequest(request: Request): Promise<TaskRecord[]> {
  const user = await requireUser(request, false);
  return guarded(() => withUser(user.id, (tx) => selectTasks(tx, user.id)));
}

export async function createTaskForRequest(
  request: Request,
  data: CreateTaskInput,
): Promise<TaskRecord> {
  const user = await requireUser(request, true);
  await assertCreateQuota("taches", user.id);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [total] = await tx.select({ n: count() }).from(tasks).where(eq(tasks.userId, user.id));
      if ((total?.n ?? 0) >= TASK_MAX) {
        throw new CrmPublicError(`Limite de ${TASK_MAX} tâches atteinte.`);
      }
      const [row] = await tx
        .insert(tasks)
        .values({
          userId: user.id,
          title: data.title,
          type: data.type,
          priority: data.priority,
          status: data.status,
          done: data.done,
          prospectId: data.prospectId ?? null,
          dueAt: data.dueAt ? new Date(data.dueAt) : null,
          description: data.description || null,
          tags: data.tags ?? [],
          subtasks: data.subtasks ?? [],
        })
        .returning({ id: tasks.id });
      return found((await selectTasks(tx, user.id, eq(tasks.id, found(row).id)))[0]);
    }),
  );
}

export async function updateTaskForRequest(
  request: Request,
  data: UpdateTaskInput,
): Promise<TaskRecord> {
  const user = await requireUser(request, true);
  const { patch } = data;
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [row] = await tx
        .update(tasks)
        .set({
          ...patch,
          dueAt: patch.dueAt === undefined ? undefined : patch.dueAt ? new Date(patch.dueAt) : null,
          description: patch.description === undefined ? undefined : patch.description || null,
          updatedAt: new Date(),
        })
        .where(and(eq(tasks.userId, user.id), eq(tasks.id, data.id)))
        .returning({ id: tasks.id });
      return found((await selectTasks(tx, user.id, eq(tasks.id, found(row).id)))[0]);
    }),
  );
}

export async function deleteTaskForRequest(request: Request, data: CrmId): Promise<CrmId> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .delete(tasks)
        .where(and(eq(tasks.userId, user.id), eq(tasks.id, data.id)))
        .returning({ id: tasks.id }),
    );
    return found(row);
  });
}

// ---------- Affaires ----------

async function selectDeals(tx: UserTransaction, userId: string, where?: SQL) {
  const rows = await tx
    .select({ deal: deals, contact: prospects.name, company: companies.name })
    .from(deals)
    .leftJoin(prospects, and(eq(prospects.id, deals.prospectId), eq(prospects.userId, userId)))
    .leftJoin(companies, and(eq(companies.id, deals.companyId), eq(companies.userId, userId)))
    .where(and(eq(deals.userId, userId), where))
    .orderBy(desc(deals.createdAt))
    .limit(DEAL_MAX);
  return rows.map(({ deal, contact, company }): DealRecord => ({
    id: deal.id,
    name: deal.name,
    prospectId: deal.prospectId,
    contact: contact ?? "",
    companyId: deal.companyId,
    company: company ?? "",
    amount: deal.amountCents / 100,
    amountCents: deal.amountCents,
    currency: deal.currency,
    stage: deal.stage as DealRecord["stage"],
    probability: deal.probability,
    closeDate: deal.closeDate,
    nextStep: deal.nextStep ?? "",
    notes: deal.notes ?? "",
    createdAt: deal.createdAt.toISOString(),
    updatedAt: deal.updatedAt.toISOString(),
  }));
}

const toCents = (amount: number) => Math.round(amount * 100);

export async function listDealsForRequest(request: Request): Promise<DealRecord[]> {
  const user = await requireUser(request, false);
  return guarded(() => withUser(user.id, (tx) => selectDeals(tx, user.id)));
}

export async function createDealForRequest(
  request: Request,
  data: CreateDealInput,
): Promise<DealRecord> {
  const user = await requireUser(request, true);
  await assertCreateQuota("affaires", user.id);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [total] = await tx.select({ n: count() }).from(deals).where(eq(deals.userId, user.id));
      if ((total?.n ?? 0) >= DEAL_MAX) {
        throw new CrmPublicError(`Limite de ${DEAL_MAX} affaires atteinte.`);
      }
      const [row] = await tx
        .insert(deals)
        .values({
          userId: user.id,
          name: data.name,
          prospectId: data.prospectId ?? null,
          companyId: data.companyId ?? null,
          amountCents: toCents(data.amount),
          currency: data.currency,
          stage: data.stage,
          probability: data.probability,
          closeDate: data.closeDate ?? null,
          nextStep: data.nextStep || null,
          notes: data.notes || null,
        })
        .returning({ id: deals.id });
      return found((await selectDeals(tx, user.id, eq(deals.id, found(row).id)))[0]);
    }),
  );
}

export async function updateDealForRequest(
  request: Request,
  data: UpdateDealInput,
): Promise<DealRecord> {
  const user = await requireUser(request, true);
  const { amount, nextStep, notes, ...rest } = data.patch;
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [row] = await tx
        .update(deals)
        .set({
          ...rest,
          amountCents: amount === undefined ? undefined : toCents(amount),
          nextStep: nextStep === undefined ? undefined : nextStep || null,
          notes: notes === undefined ? undefined : notes || null,
          updatedAt: new Date(),
        })
        .where(and(eq(deals.userId, user.id), eq(deals.id, data.id)))
        .returning({ id: deals.id });
      return found((await selectDeals(tx, user.id, eq(deals.id, found(row).id)))[0]);
    }),
  );
}

export async function deleteDealForRequest(request: Request, data: CrmId): Promise<CrmId> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .delete(deals)
        .where(and(eq(deals.userId, user.id), eq(deals.id, data.id)))
        .returning({ id: deals.id }),
    );
    return found(row);
  });
}
