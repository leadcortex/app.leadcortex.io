// src/shared/domain/lead-list.ts

import { z } from "zod";

import { LEAD_BULK_MAX } from "./lead";

export const LEAD_LIST_NAME_MAX = 80;
// Listes actives par utilisateur.
export const LEAD_LIST_MAX = 100;
// Réordonnancement : l'ordre complet d'une vue du tableur.
export const LEAD_ORDER_MAX = 5_000;
// Pages d'affichage d'une liste (même limite que la contrainte en base).
export const LEAD_LIST_PAGE_MAX = 50;
export const LEAD_LIST_PAGE_NAME_MAX = 40;

export type LeadListPage = { name: string; leadIds: string[] };
/** leadIds : toutes les pages concaténées dans l'ordre ; pages : au moins une. */
export type LeadList = { id: string; name: string; leadIds: string[]; pages: LeadListPage[] };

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
// page absente : dernière page ; au-delà de la dernière : ramenée à la dernière.
export const addLeadsToListSchema = leadListLeadsSchema.extend({
  page: z
    .int()
    .min(0)
    .max(LEAD_LIST_PAGE_MAX - 1)
    .optional(),
});
export const reorderLeadListSchema = z.strictObject({
  listId: z.uuid(),
  leadIds: uniqueIds(LEAD_ORDER_MAX),
});
export const reorderLeadsSchema = z.strictObject({ leadIds: uniqueIds(LEAD_ORDER_MAX) });
// Pages de « Tous les prospects » (même limite que la contrainte en base).
export const LEAD_PAGE_MAX = 500;
/** Une page = la liste ordonnée de ses prospects ; une seule page = pages automatiques. */
export const leadsLayoutSchema = z.strictObject({
  pages: z
    .array(z.array(z.uuid()).max(LEAD_ORDER_MAX))
    .min(1)
    .max(LEAD_PAGE_MAX)
    .refine((pages) => {
      const ids = pages.flat();
      return ids.length <= LEAD_ORDER_MAX && new Set(ids).size === ids.length;
    }),
});
export const leadListLayoutSchema = z.strictObject({
  listId: z.uuid(),
  pages: z
    .array(
      z.strictObject({
        name: z.string().trim().max(LEAD_LIST_PAGE_NAME_MAX),
        leadIds: z.array(z.uuid()).max(LEAD_ORDER_MAX),
      }),
    )
    .min(1)
    .max(LEAD_LIST_PAGE_MAX)
    .refine((pages) => {
      const ids = pages.flatMap((page) => page.leadIds);
      return ids.length <= LEAD_ORDER_MAX && new Set(ids).size === ids.length;
    }),
});
