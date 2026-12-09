// src/server/crm/crm.schema.ts
// Schémas d'entrée des tâches et affaires, et types renvoyés au navigateur.
// Sans dépendance serveur : importable par le front (types uniquement).

import { z } from "zod";

export const TASK_MAX = 2_000;
export const DEAL_MAX = 1_000;

export const TASK_TYPES = ["call", "email", "linkedin", "follow-up"] as const;
export const TASK_PRIORITIES = ["high", "med", "low"] as const;
export const TASK_STATUSES = ["todo", "in-progress", "blocked", "done"] as const;
export const DEAL_STAGES = ["qualified", "proposal", "negotiation", "won", "lost"] as const;

export type Subtask = { id: string; title: string; done: boolean };

/** Tâche telle que renvoyée par le serveur ; contact = nom du prospect lié ou "". */
export type TaskRecord = {
  id: string;
  title: string;
  type: (typeof TASK_TYPES)[number];
  priority: (typeof TASK_PRIORITIES)[number];
  status: (typeof TASK_STATUSES)[number];
  done: boolean;
  prospectId: string | null;
  contact: string;
  dueAt: string | null;
  description: string;
  tags: string[];
  subtasks: Subtask[];
  createdAt: string;
  updatedAt: string;
};

/** Affaire telle que renvoyée par le serveur ; amount en euros (amountCents / 100). */
export type DealRecord = {
  id: string;
  name: string;
  prospectId: string | null;
  contact: string;
  companyId: string | null;
  company: string;
  amount: number;
  amountCents: number;
  currency: string;
  stage: (typeof DEAL_STAGES)[number];
  probability: number;
  closeDate: string | null;
  nextStep: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

const idSchema = z.strictObject({ id: z.uuid() });
const isoDateTime = z.iso.datetime({ offset: true });

const taskFields = {
  title: z.string().trim().min(1).max(200),
  type: z.enum(TASK_TYPES),
  priority: z.enum(TASK_PRIORITIES),
  status: z.enum(TASK_STATUSES),
  done: z.boolean(),
  prospectId: z.uuid().nullable(),
  dueAt: isoDateTime.nullable(),
  description: z.string().max(2000),
  tags: z.array(z.string().trim().min(1).max(60)).max(20),
  subtasks: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(64),
        title: z.string().trim().min(1).max(200),
        done: z.boolean(),
      }),
    )
    .max(50),
};

export const taskIdSchema = idSchema;
export const createTaskSchema = z.strictObject({
  ...taskFields,
  priority: taskFields.priority.default("med"),
  status: taskFields.status.default("todo"),
  done: taskFields.done.default(false),
  prospectId: taskFields.prospectId.optional(),
  dueAt: taskFields.dueAt.optional(),
  description: taskFields.description.optional(),
  tags: taskFields.tags.optional(),
  subtasks: taskFields.subtasks.optional(),
});
export const updateTaskSchema = z.strictObject({
  id: z.uuid(),
  patch: z
    .strictObject(taskFields)
    .partial()
    .refine((patch) => Object.keys(patch).length > 0),
});

// Montant en euros, borné sous la limite d'un integer Postgres en centimes.
const amount = z.number().min(0).max(20_000_000);
const dealFields = {
  name: z.string().trim().min(1).max(200),
  prospectId: z.uuid().nullable(),
  companyId: z.uuid().nullable(),
  amount,
  currency: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{3}$/),
  stage: z.enum(DEAL_STAGES),
  probability: z.int().min(0).max(100),
  closeDate: z.iso.date().nullable(),
  nextStep: z.string().max(500),
  notes: z.string().max(5000),
};

export const dealIdSchema = idSchema;
export const createDealSchema = z.strictObject({
  ...dealFields,
  prospectId: dealFields.prospectId.optional(),
  companyId: dealFields.companyId.optional(),
  amount: amount.default(0),
  currency: dealFields.currency.default("eur"),
  stage: dealFields.stage.default("qualified"),
  probability: dealFields.probability.default(0),
  closeDate: dealFields.closeDate.optional(),
  nextStep: dealFields.nextStep.optional(),
  notes: dealFields.notes.optional(),
});
export const updateDealSchema = z.strictObject({
  id: z.uuid(),
  patch: z
    .strictObject(dealFields)
    .partial()
    .refine((patch) => Object.keys(patch).length > 0),
});

export type CreateTaskInput = z.output<typeof createTaskSchema>;
export type UpdateTaskInput = z.output<typeof updateTaskSchema>;
export type CreateDealInput = z.output<typeof createDealSchema>;
export type UpdateDealInput = z.output<typeof updateDealSchema>;
export type CrmId = z.output<typeof idSchema>;
