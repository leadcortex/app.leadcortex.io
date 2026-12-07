// src/server/prospects/lead-lists.server.ts

import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";

import {
  LEAD_LIST_MAX,
  createLeadListSchema,
  leadListIdSchema,
  leadListLeadsSchema,
  renameLeadListSchema,
  reorderLeadListSchema,
  reorderLeadsSchema,
  type LeadList,
} from "../../shared/domain/lead-list";
import { leadListItems, leadLists, prospects } from "../db/auth-schema";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { assertCreateQuota } from "../security/create-quota.server";
import { PublicError, guarded, parseOrRefuse, requireUser } from "./prospects.server";

export type CreateLeadListInput = z.output<typeof createLeadListSchema>;
export type RenameLeadListInput = z.output<typeof renameLeadListSchema>;
export type LeadListIdInput = z.output<typeof leadListIdSchema>;
export type LeadListLeadsInput = z.output<typeof leadListLeadsSchema>;
export type ReorderLeadListInput = z.output<typeof reorderLeadListSchema>;
export type ReorderLeadsInput = z.output<typeof reorderLeadsSchema>;

export const parseCreateLeadList = (data: unknown): CreateLeadListInput =>
  parseOrRefuse(createLeadListSchema, data);
export const parseRenameLeadList = (data: unknown): RenameLeadListInput =>
  parseOrRefuse(renameLeadListSchema, data);
export const parseLeadListId = (data: unknown): LeadListIdInput =>
  parseOrRefuse(leadListIdSchema, data);
export const parseLeadListLeads = (data: unknown): LeadListLeadsInput =>
  parseOrRefuse(leadListLeadsSchema, data);
export const parseReorderLeadList = (data: unknown): ReorderLeadListInput =>
  parseOrRefuse(reorderLeadListSchema, data);
export const parseReorderLeads = (data: unknown): ReorderLeadsInput =>
  parseOrRefuse(reorderLeadsSchema, data);

const LIST_NOT_FOUND = "Liste introuvable.";
const TOO_MANY_LISTS = `Limite de ${LEAD_LIST_MAX} listes atteinte.`;

const ownList = (userId: string, id: string) =>
  and(eq(leadLists.userId, userId), eq(leadLists.id, id), isNull(leadLists.deletedAt));

// Un seul paramètre lié ; les identifiants sont déjà validés comme UUID.
const uuidArray = (ids: string[]) => sql`${`{${ids.join(",")}}`}::uuid[]`;

async function assertOwnList(tx: UserTransaction, userId: string, listId: string) {
  const [row] = await tx
    .select({ id: leadLists.id })
    .from(leadLists)
    .where(ownList(userId, listId))
    .limit(1);
  if (!row) throw new PublicError(LIST_NOT_FOUND);
}

export async function listLeadListsForRequest(request: Request): Promise<LeadList[]> {
  const user = await requireUser(request, false);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const lists = await tx
        .select({ id: leadLists.id, name: leadLists.name })
        .from(leadLists)
        .where(and(eq(leadLists.userId, user.id), isNull(leadLists.deletedAt)))
        .orderBy(asc(leadLists.createdAt), asc(leadLists.id));
      // Les prospects à la corbeille ne sont pas renvoyés (comme dans listLeads).
      const items = await tx
        .select({ listId: leadListItems.listId, leadId: leadListItems.leadId })
        .from(leadListItems)
        .innerJoin(
          prospects,
          and(eq(prospects.id, leadListItems.leadId), isNull(prospects.deletedAt)),
        )
        .where(eq(leadListItems.userId, user.id))
        .orderBy(asc(leadListItems.position), asc(leadListItems.leadId));
      const byList = new Map(lists.map((list) => [list.id, [] as string[]]));
      for (const item of items) byList.get(item.listId)?.push(item.leadId);
      return lists.map((list) => ({ ...list, leadIds: byList.get(list.id) ?? [] }));
    }),
  );
}

export async function createLeadListForRequest(
  request: Request,
  data: CreateLeadListInput,
): Promise<{ id: string; name: string }> {
  const user = await requireUser(request, true);
  await assertCreateQuota("listes-prospects", user.id);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [existing] = await tx
        .select({ total: count() })
        .from(leadLists)
        .where(and(eq(leadLists.userId, user.id), isNull(leadLists.deletedAt)));
      if ((existing?.total ?? 0) >= LEAD_LIST_MAX) throw new PublicError(TOO_MANY_LISTS);
      const [row] = await tx
        .insert(leadLists)
        .values({ userId: user.id, name: data.name })
        .returning({ id: leadLists.id, name: leadLists.name });
      if (!row) throw new Error("La création de la liste a échoué.");
      return row;
    }),
  );
}

export async function renameLeadListForRequest(
  request: Request,
  data: RenameLeadListInput,
): Promise<{ id: string; name: string }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .update(leadLists)
        .set({ name: data.name })
        .where(ownList(user.id, data.id))
        .returning({ id: leadLists.id, name: leadLists.name }),
    );
    if (!row) throw new PublicError(LIST_NOT_FOUND);
    return row;
  });
}

/** Met la liste à la corbeille ; les prospects ne sont pas touchés. */
export async function trashLeadListForRequest(
  request: Request,
  data: LeadListIdInput,
): Promise<{ id: string }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .update(leadLists)
        .set({ deletedAt: new Date() })
        .where(ownList(user.id, data.id))
        .returning({ id: leadLists.id }),
    );
    if (!row) throw new PublicError(LIST_NOT_FOUND);
    return row;
  });
}

/** Ajoute à la fin de la liste ; ignore les doublons et les prospects qui ne sont pas à soi. */
export async function addLeadsToListForRequest(
  request: Request,
  data: LeadListLeadsInput,
): Promise<{ ids: string[] }> {
  const user = await requireUser(request, true);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      await assertOwnList(tx, user.id, data.listId);
      const rows = await tx.execute<{ lead_id: string }>(sql`
        insert into ${leadListItems} (user_id, list_id, lead_id, position)
        select ${user.id}::uuid, ${data.listId}::uuid, p.id,
          coalesce((select max(position) from ${leadListItems}
                    where list_id = ${data.listId}::uuid), -1) + o.ord
        from unnest(${uuidArray(data.leadIds)}) with ordinality as o(id, ord)
        join ${prospects} p on p.id = o.id
        where p.user_id = ${user.id}::uuid and p.deleted_at is null
        on conflict do nothing
        returning lead_id`);
      const added = new Set(rows.map((row) => row.lead_id));
      return { ids: data.leadIds.filter((id) => added.has(id)) };
    }),
  );
}

export async function removeLeadsFromListForRequest(
  request: Request,
  data: LeadListLeadsInput,
): Promise<{ ids: string[] }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .delete(leadListItems)
        .where(
          and(
            eq(leadListItems.userId, user.id),
            eq(leadListItems.listId, data.listId),
            inArray(leadListItems.leadId, data.leadIds),
          ),
        )
        .returning({ id: leadListItems.leadId }),
    );
    return { ids: rows.map((row) => row.id) };
  });
}

/**
 * Réécrit les positions : les prospects cités d'abord, dans l'ordre donné,
 * puis les autres éléments de la liste dans leur ordre actuel.
 */
export async function reorderLeadListForRequest(
  request: Request,
  data: ReorderLeadListInput,
): Promise<void> {
  const user = await requireUser(request, true);
  await guarded(() =>
    withUser(user.id, async (tx) => {
      await assertOwnList(tx, user.id, data.listId);
      await tx.execute(sql`
        with o as (select id, ord from unnest(${uuidArray(data.leadIds)}) with ordinality as o(id, ord)),
        ranked as (
          select i.lead_id,
            (row_number() over (order by o.ord nulls last, i.position, i.lead_id) - 1)::int as pos
          from ${leadListItems} i left join o on o.id = i.lead_id
          where i.list_id = ${data.listId}::uuid and i.user_id = ${user.id}::uuid
        )
        update ${leadListItems} t set position = ranked.pos
        from ranked
        where t.list_id = ${data.listId}::uuid and t.lead_id = ranked.lead_id
          and t.position is distinct from ranked.pos`);
    }),
  );
}

/**
 * Ordre global du tableur : les prospects cités d'abord, dans l'ordre donné,
 * puis les autres prospects actifs dans l'ordre actuel de listLeads.
 * Les identifiants qui ne sont pas à l'utilisateur sont ignorés.
 */
export async function reorderLeadsForRequest(
  request: Request,
  data: ReorderLeadsInput,
): Promise<void> {
  const user = await requireUser(request, true);
  await guarded(() =>
    withUser(user.id, (tx) =>
      tx.execute(sql`
        with o as (select id, ord from unnest(${uuidArray(data.leadIds)}) with ordinality as o(id, ord)),
        ranked as (
          select p.id,
            (row_number() over (
              order by o.ord nulls last, p.position nulls last, p.created_at desc, p.id desc
            ) - 1)::int as pos
          from ${prospects} p left join o on o.id = p.id
          where p.user_id = ${user.id}::uuid and p.deleted_at is null
        )
        update ${prospects} t set position = ranked.pos
        from ranked
        where t.id = ranked.id and t.user_id = ${user.id}::uuid
          and t.position is distinct from ranked.pos`),
    ),
  );
}
