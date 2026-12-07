// frontend/components/people/trash-dialog.tsx
// Corbeille des prospects : restaurer ou effacer définitivement (droit à l'effacement).

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Lead } from "@/lib/data/mock-data";
import { errorMessage, fetchAllLeads, serverPurge } from "@/lib/people/lead-sync";
import { useAppStore } from "@/lib/state/store";

export function TrashDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { restoreLeads } = useAppStore();
  const [items, setItems] = useState<Lead[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setItems(null);
    setFailed(false);
    try {
      setItems(await fetchAllLeads(true));
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const restore = async (ids: string[]) => {
    setBusy(true);
    const restored = await restoreLeads(ids);
    setBusy(false);
    if (restored.length) {
      setItems((list) => list?.filter((l) => !ids.includes(l.id)) ?? null);
      toast.success(`${restored.length} prospect(s) restauré(s)`);
    }
  };

  const purge = async (ids: string[]) => {
    const label = ids.length > 1 ? `ces ${ids.length} prospects` : "ce prospect";
    if (!window.confirm(`Effacer définitivement ${label} ? Cette action est irréversible.`)) return;
    setBusy(true);
    try {
      for (let i = 0; i < ids.length; i += 500) await serverPurge(ids.slice(i, i + 500));
      setItems((list) => list?.filter((l) => !ids.includes(l.id)) ?? null);
      toast.success("Effacé définitivement");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const all = items?.map((l) => l.id) ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Corbeille</DialogTitle>
          <DialogDescription>
            Les prospects supprimés restent ici jusqu'à leur effacement définitif.
          </DialogDescription>
        </DialogHeader>

        {failed ? (
          <p className="text-sm">
            Impossible de charger la corbeille.{" "}
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => void load()}
            >
              Réessayer
            </button>
          </p>
        ) : items === null ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-4">
            <img
              src="/images/app/corbeille.svg"
              alt=""
              aria-hidden
              draggable={false}
              className="h-auto w-full max-w-[360px] select-none"
            />
            <p className="text-sm text-muted-foreground">La corbeille est vide.</p>
          </div>
        ) : (
          // min-w-0 : sinon les noms longs élargissent la colonne de la grille au-delà de la modale
          <div className="min-w-0 space-y-3">
            <ul className="max-h-80 divide-y divide-border overflow-y-auto">
              {items.map((lead) => (
                <li key={lead.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{lead.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[lead.title, lead.company].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void restore([lead.id])}
                    className="rounded-lg px-2 py-1 text-xs hover:bg-surface disabled:opacity-50"
                  >
                    Restaurer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void purge([lead.id])}
                    className="rounded-lg px-2 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-50"
                  >
                    Effacer
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void restore(all)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-surface disabled:opacity-50"
              >
                Tout restaurer
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void purge(all)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-50"
              >
                Vider la corbeille
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
