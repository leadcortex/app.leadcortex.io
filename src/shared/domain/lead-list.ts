// src/shared/domain/lead-list.ts

import { z } from "zod";

import { LEAD_BULK_MAX } from "./lead";

export const LEAD_LIST_NAME_MAX = 80;
// Listes actives par utilisateur.
export const LEAD_LIST_MAX = 100;
// Réordonnancement : l'ordre complet d'une vue du tableur.
export const LEAD_ORDER_MAX = 5_000;

export type LeadList = { id: string; name: string; leadIds: string[] };

const uniqueIds = (max: number) =>
  z
    .array(z.uuid())
    .min(1)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length);

const listName = z.string().trim().min(1).max(LEAD_LIST_NAME_MAX);

export const createLeadListSchema = z.strictObject({ name: listName });
export const renameLeadListSchema = z.strictObject({ id: z.uuid(), name: listName });
export const leadListIdSchema = z.strictObject({ id: z.uuid() });
export const leadListLeadsSchema = z.strictObject({
  listId: z.uuid(),
  leadIds: uniqueIds(LEAD_BULK_MAX),
});
export const reorderLeadListSchema = z.strictObject({
  listId: z.uuid(),
  leadIds: uniqueIds(LEAD_ORDER_MAX),
});
export const reorderLeadsSchema = z.strictObject({ leadIds: uniqueIds(LEAD_ORDER_MAX) });
