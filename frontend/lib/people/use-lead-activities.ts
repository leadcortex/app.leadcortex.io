// frontend/lib/people/use-lead-activities.ts
// Journal d'un prospect (notes, appels, emails, rendez-vous, tâches), enregistré en base.

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import type { ActivityKind, LeadActivity } from "@shared/domain/lead";
import {
  createLeadActivity,
  deleteLeadActivity,
  listLeadActivities,
  updateLeadActivity,
} from "@server/prospects/prospects.functions";

import { errorMessage, isServerId } from "./lead-sync";

export type NewActivity = {
  kind: ActivityKind;
  title: string;
  body?: string;
  dueAt?: string;
  done?: boolean;
};

export function useLeadActivities(prospectId: string | undefined) {
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const reload = useCallback(async () => {
    if (!prospectId || !isServerId(prospectId)) {
      setActivities([]);
      setStatus("ready");
      return;
    }
    setStatus("loading");
    try {
      setActivities(await listLeadActivities({ data: { prospectId } }));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [prospectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (activity: NewActivity): Promise<LeadActivity | null> => {
      if (!prospectId || !isServerId(prospectId)) return null;
      try {
        const created = await createLeadActivity({
          data: {
            prospectId,
            ...activity,
            title: activity.title.slice(0, 200),
            body: activity.body?.slice(0, 5000) || undefined,
          },
        });
        setActivities((list) => [created, ...list]);
        return created;
      } catch (error) {
        toast.error(errorMessage(error));
        return null;
      }
    },
    [prospectId],
  );

  const setDone = useCallback(async (id: string, done: boolean) => {
    try {
      const updated = await updateLeadActivity({ data: { id, done } });
      setActivities((list) => list.map((a) => (a.id === id ? updated : a)));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }, []);

  const remove = useCallback(async (id: string) => {
    try {
      await deleteLeadActivity({ data: { id } });
      setActivities((list) => list.filter((a) => a.id !== id));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }, []);

  return { activities, status, reload, add, setDone, remove };
}
