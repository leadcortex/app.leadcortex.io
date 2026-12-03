// src/server/prospects/prospect-activities.server.ts

import { and, desc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";

import {
  activityIdSchema,
  createActivitySchema,
  listActivitiesSchema,
  updateActivitySchema,
  type ActivityKind,
  type LeadActivity,
} from "../../shared/domain/lead";
import { prospectActivities, prospects } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { assertCreateQuota } from "../security/create-quota.server";
import { found, guarded, parseOrRefuse, requireUser } from "./prospects.server";

type ActivityRow = typeof prospectActivities.$inferSelect;
export type ListActivitiesInput = z.output<typeof listActivitiesSchema>;
export type CreateActivityInput = z.output<typeof createActivitySchema>;
export type UpdateActivityInput = z.output<typeof updateActivitySchema>;
export type ActivityId = z.output<typeof activityIdSchema>;

export const parseListActivities = (data: unknown) => parseOrRefuse(listActivitiesSchema, data);
export const parseCreateActivity = (data: unknown) => parseOrRefuse(createActivitySchema, data);
export const parseUpdateActivity = (data: unknown) => parseOrRefuse(updateActivitySchema, data);
export const parseActivityId = (data: unknown) => parseOrRefuse(activityIdSchema, data);

const ACTIVITY_PAGE = 200;
// Un appel, un e-mail ou un rendez-vous fait compter le prospect comme contacté.
const CONTACT_KINDS: ActivityKind[] = ["call", "email", "meeting"];

export function rowToActivity(row: ActivityRow): LeadActivity {
  const activity: LeadActivity = {
    id: row.id,
    prospectId: row.prospectId,
    kind: row.kind as ActivityKind,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
  };
  if (row.body) activity.body = row.body;
  if (row.dueAt) activity.dueAt = row.dueAt.toISOString();
  if (row.doneAt) activity.doneAt = row.doneAt.toISOString();
  return activity;
}

export async function listActivitiesForRequest(
  request: Request,
  data: ListActivitiesInput,
): Promise<LeadActivity[]> {
  const user = await requireUser(request, false);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .select()
        .from(prospectActivities)
        .where(
          and(
            eq(prospectActivities.userId, user.id),
            eq(prospectActivities.prospectId, data.prospectId),
          ),
        )
        .orderBy(desc(prospectActivities.createdAt))
        .limit(ACTIVITY_PAGE),
    );
    return rows.map(rowToActivity);
  });
}

export async function createActivityForRequest(
  request: Request,
  data: CreateActivityInput,
): Promise<LeadActivity> {
  const user = await requireUser(request, true);
  await assertCreateQuota("activites-prospects", user.id);
  return guarded(async () =>
    withUser(user.id, async (tx) => {
      // Le prospect doit exister, être à l'utilisateur et hors corbeille.
      const [lead] = await tx
        .select({ id: prospects.id })
        .from(prospects)
        .where(
          and(
            eq(prospects.userId, user.id),
            eq(prospects.id, data.prospectId),
            isNull(prospects.deletedAt),
          ),
        )
        .limit(1);
      found(lead);
      const now = new Date();
      const [row] = await tx
        .insert(prospectActivities)
        .values({
          userId: user.id,
          prospectId: data.prospectId,
          kind: data.kind,
          title: data.title,
          body: data.body || null,
          dueAt: data.dueAt ? new Date(data.dueAt) : null,
          doneAt: data.done ? now : null,
        })
        .returning();
      if (CONTACT_KINDS.includes(data.kind) && !data.dueAt) {
        await tx
          .update(prospects)
          .set({ lastContactedAt: now })
          .where(and(eq(prospects.userId, user.id), eq(prospects.id, data.prospectId)));
      }
      return rowToActivity(found(row));
    }),
  );
}

export async function updateActivityForRequest(
  request: Request,
  data: UpdateActivityInput,
): Promise<LeadActivity> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .update(prospectActivities)
        .set({ doneAt: data.done ? new Date() : null })
        .where(and(eq(prospectActivities.userId, user.id), eq(prospectActivities.id, data.id)))
        .returning(),
    );
    return rowToActivity(found(row));
  });
}

export async function deleteActivityForRequest(
  request: Request,
  data: ActivityId,
): Promise<{ id: string }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .delete(prospectActivities)
        .where(and(eq(prospectActivities.userId, user.id), eq(prospectActivities.id, data.id)))
        .returning({ id: prospectActivities.id }),
    );
    return found(row);
  });
}
