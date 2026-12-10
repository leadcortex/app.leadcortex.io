// frontend/components/sequences/enroll-dialog.tsx
// Inscrit des prospects à une séquence. Soit la séquence est connue (fiche séquence) et on choisit
// les prospects, soit les prospects sont connus (liste des prospects) et on choisit la séquence.

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { enrollProspects } from "@server/sequences/sequences.functions";
import type { EnrollResult } from "@server/sequences/sequences.schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2 } from "@/components/icons";
import { errorText, useRefreshSequences, useSequences } from "@/hooks/use-sequences";
import { useAppStore } from "@/lib/state/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BATCH_MAX = 500;

export function EnrollDialog({
  open,
  onOpenChange,
  sequenceId,
  prospectIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Séquence imposée : l'utilisateur choisit les prospects. */
  sequenceId?: string;
  /** Prospects imposés : l'utilisateur choisit la séquence. */
  prospectIds?: string[];
}) {
  const { leads } = useAppStore();
  const sequences = useSequences();
  const refresh = useRefreshSequences();
  const [pickedSequence, setPickedSequence] = useState("");
  const [pickedProspects, setPickedProspects] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EnrollResult | null>(null);

  const byId = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const choices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads
      .filter((l) => !l.deletedAt && UUID.test(l.id))
      .filter((l) => !q || `${l.name} ${l.company}`.toLowerCase().includes(q))
      .slice(0, 200);
  }, [leads, query]);

  const targetSequence = sequenceId ?? pickedSequence;
  const targetProspects = prospectIds
    ? prospectIds.filter((id) => UUID.test(id))
    : [...pickedProspects];
  const ready = targetSequence !== "" && targetProspects.length > 0 && !busy;

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setResult(null);
      setPickedProspects(new Set());
      setPickedSequence("");
      setQuery("");
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      const res = await enrollProspects({
        data: {
          sequenceId: targetSequence,
          prospectIds: targetProspects.slice(0, BATCH_MAX),
        },
      });
      setResult(res);
      await refresh();
      if (res.enrolled.length > 0) {
        toast.success(
          `${res.enrolled.length} prospect${res.enrolled.length > 1 ? "s" : ""} inscrit${res.enrolled.length > 1 ? "s" : ""}`,
        );
      }
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const name = (id: string) => byId.get(id)?.name ?? "Prospect";

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Ajouter à une séquence</DialogTitle>
          <DialogDescription>
            Un prospect sans e-mail, ou dont une variable manque, est refusé avec sa raison.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4 text-sm">
            <p>
              {result.enrolled.length} inscrit{result.enrolled.length > 1 ? "s" : ""},{" "}
              {result.refused.length} refusé{result.refused.length > 1 ? "s" : ""}.
            </p>
            {result.refused.length > 0 && (
              <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {result.refused.map((r) => (
                  <li key={r.prospectId} className="px-3 py-2">
                    <p className="font-medium">{name(r.prospectId)}</p>
                    <p className="text-xs text-muted-foreground">{r.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {!sequenceId && (
              <div className="space-y-2">
                <label htmlFor="enroll-seq" className="text-[13px] font-medium">
                  Séquence
                </label>
                <select
                  id="enroll-seq"
                  value={pickedSequence}
                  onChange={(e) => setPickedSequence(e.target.value)}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
                >
                  <option value="">Choisir une séquence</option>
                  {(sequences.data ?? [])
                    .filter((s) => s.status !== "archived")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
                {sequences.data?.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Aucune séquence. Créez-en une depuis la page Séquences.
                  </p>
                )}
              </div>
            )}
            {prospectIds ? (
              <p className="text-sm text-muted-foreground">
                {targetProspects.length} prospect{targetProspects.length > 1 ? "s" : ""} sélectionné
                {targetProspects.length > 1 ? "s" : ""}.
              </p>
            ) : (
              <div className="space-y-2">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Rechercher un prospect"
                  aria-label="Rechercher un prospect"
                  className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
                />
                {choices.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Aucun prospect trouvé.
                  </p>
                ) : (
                  <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                    {choices.map((l) => (
                      <li key={l.id}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-surface">
                          <input
                            type="checkbox"
                            checked={pickedProspects.has(l.id)}
                            onChange={() =>
                              setPickedProspects((prev) => {
                                const next = new Set(prev);
                                if (!next.delete(l.id)) next.add(l.id);
                                return next;
                              })
                            }
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {l.name}
                            <span className="text-muted-foreground"> · {l.company}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button onClick={() => close(false)}>Fermer</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => close(false)}>
                Annuler
              </Button>
              <Button onClick={submit} disabled={!ready}>
                {busy && <Loader2 className="animate-spin" />} Inscrire
                {targetProspects.length > 0 && ` (${targetProspects.length})`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
