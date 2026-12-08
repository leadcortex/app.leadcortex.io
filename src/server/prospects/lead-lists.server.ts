// src/server/prospects/lead-lists.server.ts

import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";

import {
  LEAD_LIST_MAX,
  addLeadsToListSchema,
  createLeadListSchema,
  leadListIdSchema,
  leadListLayoutSchema,
  leadListLeadsSchema,
  renameLeadListSchema,
  reorderLeadListSchema,
  reorderLeadsSchema,
  leadsLayoutSchema,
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
export type AddLeadsToListInput = z.output<typeof addLeadsToListSchema>;
export type LeadListLayoutInput = z.output<typeof leadListLayoutSchema>;
export type ReorderLeadListInput = z.output<typeof reorderLeadListSchema>;
export type ReorderLeadsInput = z.output<typeof reorderLeadsSchema>;
export type LeadsLayoutInput = z.output<typeof leadsLayoutSchema>;

export const parseCreateLeadList = (data: unknown): CreateLeadListInput =>
  parseOrRefuse(createLeadListSchema, data);
export const parseRenameLeadList = (data: unknown): RenameLeadListInput =>
  parseOrRefuse(renameLeadListSchema, data);
export const parseLeadListId = (data: unknown): LeadListIdInput =>
  parseOrRefuse(leadListIdSchema, data);
export const parseLeadListLeads = (data: unknown): LeadListLeadsInput =>
  parseOrRefuse(leadListLeadsSchema, data);
export const parseAddLeadsToList = (data: unknown): AddLeadsToListInput =>
  parseOrRefuse(addLeadsToListSchema, data);
export const parseLeadListLayout = (data: unknown): LeadListLayoutInput =>
  parseOrRefuse(leadListLayoutSchema, data);
export const parseReorderLeadList = (data: unknown): ReorderLeadListInput =>
  parseOrRefuse(reorderLeadListSchema, data);
export const parseReorderLeads = (data: unknown): ReorderLeadsInput =>
  parseOrRefuse(reorderLeadsSchema, data);
export const parseLeadsLayout = (data: unknown): LeadsLayoutInput =>
  parseOrRefuse(leadsLayoutSchema, data);

const LIST_NOT_FOUND = "Liste introuvable.";
const TOO_MANY_LISTS = `Limite de ${LEAD_LIST_MAX} listes atteinte.`;

const ownList = (userId: string, id: string) =>
  and(eq(leadLists.userId, userId), eq(leadLists.id, id), isNull(leadLists.deletedAt));

// Un seul paramètre lié ; les identifiants sont déjà validés comme UUID.
const uuidArray = (ids: string[]) => sql`${`{${ids.join(",")}}`}::uuid[]`;
// Entiers déjà validés par zod.
const intArray = (values: number[]) => sql`${`{${values.join(",")}}`}::int[]`;

const pageCount = (pageNames: string[]) => Math.max(1, pageNames.length);

async function assertOwnList(tx: UserTransaction, userId: string, listId: string) {
  const [row] = await tx
    .select({ id: leadLists.id, pageNames: leadLists.pageNames })
    .from(leadLists)
    .where(ownList(userId, listId))
    .limit(1);
  if (!row) throw new PublicError(LIST_NOT_FOUND);
  return row;
}

export async function listLeadListsForRequest(request: Request): Promise<LeadList[]> {
  const user = await requireUser(request, false);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const lists = await tx
        .select({ id: leadLists.id, name: leadLists.name, pageNames: leadLists.pageNames })
        .from(leadLists)
        .where(and(eq(leadLists.userId, user.id), isNull(leadLists.deletedAt)))
        .orderBy(asc(leadLists.createdAt), asc(leadLists.id));
      // Les prospects à la corbeille ne sont pas renvoyés (comme dans listLeads).
      const items = await tx
        .select({
          listId: leadListItems.listId,
          leadId: leadListItems.leadId,
          page: leadListItems.page,
        })
        .from(leadListItems)
        .innerJoin(
          prospects,
          and(eq(prospects.id, leadListItems.leadId), isNull(prospects.deletedAt)),
        )
        .where(eq(leadListItems.userId, user.id))
        .orderBy(asc(leadListItems.page), asc(leadListItems.position), asc(leadListItems.leadId));
      const byList = new Map(
        lists.map((list) => [
          list.id,
          Array.from({ length: pageCount(list.pageNames) }, (_, index) => ({
            name: list.pageNames[index] ?? "",
            leadIds: [] as string[],
          })),
        ]),
      );
      for (const item of items) {
        const pages = byList.get(item.listId);
        // Page hors limites (écriture concurrente d'une mise en page) : ramenée à la dernière.
        pages?.[Math.min(item.page, pages.length - 1)]?.leadIds.push(item.leadId);
      }
      return lists.map(({ id, name }) => {
        const pages = byList.get(id) ?? [{ name: "", leadIds: [] }];
        return { id, name, leadIds: pages.flatMap((page) => page.leadIds), pages };
      });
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

/**
 * Ajoute à la fin d'une page (par défaut la dernière) ; ignore les doublons et
 * les prospects qui ne sont pas à soi.
 */
export async function addLeadsToListForRequest(
  request: Request,
  data: AddLeadsToListInput,
): Promise<{ ids: string[] }> {
  const user = await requireUser(request, true);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const list = await assertOwnList(tx, user.id, data.listId);
      const last = pageCount(list.pageNames) - 1;
      const page = Math.min(data.page ?? last, last);
      // Position globale à la liste : le tri page puis position place l'ajout en fin de page.
      const rows = await tx.execute<{ lead_id: string }>(sql`
        insert into ${leadListItems} (user_id, list_id, lead_id, page, position)
        select ${user.id}::uuid, ${data.listId}::uuid, p.id, ${page}::int,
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
 * puis les autres éléments de la liste dans leur ordre actuel. Chaque élément
 * garde sa page (le tri est page puis position).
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
 * Réécrit toute la mise en page (noms des pages, page et ordre de chaque prospect).
 * Les identifiants absents de la liste sont ignorés (jamais ajoutés) ; les
 * éléments de la liste absents du layout restent, à la fin de la dernière page.
 */
export async function setLeadListLayoutForRequest(
  request: Request,
  data: LeadListLayoutInput,
): Promise<void> {
  const user = await requireUser(request, true);
  const ids = data.pages.flatMap((page) => page.leadIds);
  const pageOf = data.pages.flatMap((page, index) => page.leadIds.map(() => index));
  const last = data.pages.length - 1;
  await guarded(() =>
    withUser(user.id, async (tx) => {
      // Verrouille la ligne de la liste : deux mises en page ne se croisent pas.
      const [row] = await tx
        .update(leadLists)
        .set({ pageNames: data.pages.map((page) => page.name) })
        .where(ownList(user.id, data.listId))
        .returning({ id: leadLists.id });
      if (!row) throw new PublicError(LIST_NOT_FOUND);
      await tx.execute(sql`
        with o as (
          select id, page, ord
          from unnest(${uuidArray(ids)}, ${intArray(pageOf)}) with ordinality as o(id, page, ord)
        ),
        ranked as (
          select i.lead_id, coalesce(o.page, ${last}::int) as page,
            (row_number() over (
              order by coalesce(o.page, ${last}::int), o.ord nulls last, i.page, i.position, i.lead_id
            ) - 1)::int as pos
          from ${leadListItems} i left join o on o.id = i.lead_id
          where i.list_id = ${data.listId}::uuid and i.user_id = ${user.id}::uuid
        )
        update ${leadListItems} t set page = ranked.page, position = ranked.pos
        from ranked
        where t.list_id = ${data.listId}::uuid and t.lead_id = ranked.lead_id
          and (t.page, t.position) is distinct from (ranked.page, ranked.pos)`);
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

/**
 * Pages de « Tous les prospects » : page et ordre de chaque prospect cité.
 * Les prospects actifs absents du layout vont à la fin de la dernière page ;
 * les identifiants qui ne sont pas à l'utilisateur sont ignorés.
 */
export async function setLeadsLayoutForRequest(
  request: Request,
  data: LeadsLayoutInput,
): Promise<void> {
  const user = await requireUser(request, true);
  const ids = data.pages.flat();
  const pageOf = data.pages.flatMap((page, index) => page.map(() => index));
  const last = data.pages.length - 1;
  await guarded(() =>
    withUser(user.id, (tx) =>
      tx.execute(sql`
        with o as (
          select id, page, ord
          from unnest(${uuidArray(ids)}, ${intArray(pageOf)}) with ordinality as o(id, page, ord)
        ),
        ranked as (
          select p.id, coalesce(o.page, ${last}::int) as page,
            (row_number() over (
              order by coalesce(o.page, ${last}::int), o.ord nulls last,
                p.position nulls last, p.created_at desc, p.id desc
            ) - 1)::int as pos
          from ${prospects} p left join o on o.id = p.id
          where p.user_id = ${user.id}::uuid and p.deleted_at is null
        )
        update ${prospects} t set page = ranked.page, position = ranked.pos
        from ranked
        where t.id = ranked.id and t.user_id = ${user.id}::uuid
          and (t.page, t.position) is distinct from (ranked.page, ranked.pos)`),
    ),
  );
}
