// frontend/lib/people/use-lead-lists.ts
// Listes de prospects partagées entre la page Prospects et la modale Tableur :
// un seul cache en mémoire, mises à jour optimistes, retour arrière si le serveur refuse.

import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";

import {
  addLeadsToList,
  createLeadList,
  listLeadLists,
  removeLeadsFromList,
  renameLeadList,
  setLeadListLayout,
  trashLeadList,
} from "@server/prospects/lead-lists.functions";
import { errorMessage, isServerId } from "@/lib/people/lead-sync";
import { flattenPages, normalizePages, type ListPage } from "@/lib/people/list-layout";

export type LeadListView = { id: string; name: string; pages: ListPage[] };

let lists: LeadListView[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const set = (next: LeadListView[]) => {
  lists = next;
  emit();
};
const patch = (id: string, fn: (l: LeadListView) => LeadListView) =>
  set((lists ?? []).map((l) => (l.id === id ? fn(l) : l)));

export function reloadLeadLists(): Promise<void> {
  loading = listLeadLists()
    .then((rows) =>
      set(
        rows
          // La plus récente en haut : une nouvelle liste apparaît en premier.
          .slice()
          .reverse()
          .map((l) => ({ id: l.id, name: l.name, pages: normalizePages(l.pages, l.leadIds) })),
      ),
    )
    .catch((e) => {
      toast.error(errorMessage(e, "Listes indisponibles."));
      if (!lists) set([]);
    });
  return loading;
}

/** Les listes, chargées si besoin (pour l'agent, hors d'un composant). */
export async function loadedLeadLists(): Promise<LeadListView[]> {
  if (!lists) await (loading ?? reloadLeadLists());
  return lists ?? [];
}

const fail = (e: unknown) => {
  toast.error(errorMessage(e));
  void reloadLeadLists();
};

export const leadListActions = {
  async create(name: string): Promise<LeadListView | null> {
    try {
      const created = await createLeadList({ data: { name } });
      const view = { id: created.id, name: created.name, pages: normalizePages(undefined) };
      set([view, ...(lists ?? [])]);
      return view;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  },
  rename(id: string, name: string) {
    patch(id, (l) => ({ ...l, name }));
    renameLeadList({ data: { id, name } }).catch(fail);
  },
  trash(id: string) {
    set((lists ?? []).filter((l) => l.id !== id));
    trashLeadList({ data: { id } }).catch(fail);
  },
  /** Ajoute à la fin d'une page (la dernière par défaut) ; ignore ceux déjà présents. */
  add(id: string, leadIds: string[], page?: number) {
    const list = lists?.find((l) => l.id === id);
    if (!list) return;
    const present = new Set(flattenPages(list.pages));
    const fresh = leadIds.filter((x) => isServerId(x) && !present.has(x));
    if (!fresh.length) {
      toast.info(`Déjà dans « ${list.name} »`);
      return;
    }
    const target = page ?? list.pages.length - 1;
    patch(id, (l) => ({
      ...l,
      pages: l.pages.map((p, i) =>
        i === target ? { ...p, leadIds: [...p.leadIds, ...fresh] } : p,
      ),
    }));
    addLeadsToList({ data: { listId: id, leadIds: fresh, page: target } }).then(
      () =>
        toast.success(
          `${fresh.length > 1 ? `${fresh.length} prospects ajoutés` : "Ajouté"} à « ${list.name} »`,
        ),
      fail,
    );
  },
  remove(id: string, leadIds: string[]) {
    patch(id, (l) => ({
      ...l,
      pages: l.pages.map((p) => ({ ...p, leadIds: p.leadIds.filter((x) => !leadIds.includes(x)) })),
    }));
    removeLeadsFromList({ data: { listId: id, leadIds } }).catch(fail);
  },
  /** Réécrit pages et ordre en une fois. */
  layout(id: string, pages: ListPage[]) {
    patch(id, (l) => ({ ...l, pages }));
    return setLeadListLayout({ data: { listId: id, pages } }).catch(fail);
  },
};

export function useLeadLists(): LeadListView[] | null {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => lists,
    () => null,
  );
  useEffect(() => {
    if (!lists && !loading) void reloadLeadLists();
  }, []);
  return value;
}
