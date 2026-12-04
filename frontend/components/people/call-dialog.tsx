// frontend/components/people/call-dialog.tsx
// Appel réel : le lien tel: ouvre le téléphone ou le logiciel d'appel de l'utilisateur,
// puis le résultat est noté sur la fiche. L'ancien softphone simulé est rangé dans
// mis-de-cote/frontend/components/people/call-dialog.tsx.

import { useEffect, useState } from "react";

import { Phone, PhoneCall } from "@/components/icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/core/utils";

const OUTCOMES = ["Joint", "Messagerie", "Pas de réponse", "Mauvais numéro"] as const;

export type CallDialogProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  lead: { name: string; phone?: string; company?: string };
  /** Enregistre l'appel ; renvoie false si l'enregistrement a échoué. */
  onLogged: (call: { outcome: string; note: string }) => Promise<boolean>;
};

export function CallDialog({ open, onOpenChange, lead, onLogged }: CallDialogProps) {
  const [outcome, setOutcome] = useState<string>(OUTCOMES[0]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOutcome(OUTCOMES[0]);
    setNote("");
  }, [open]);

  const tel = lead.phone ? `tel:${lead.phone.replace(/[^\d+]/g, "")}` : null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const ok = await onLogged({ outcome, note: note.trim() });
    setSaving(false);
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Appeler {lead.name}</DialogTitle>
          <DialogDescription>
            {lead.phone ?? "Aucun numéro"}
            {lead.company ? ` · ${lead.company}` : ""}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={save} className="space-y-4">
          {tel && (
            <a
              href={tel}
              className="flex h-11 items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium hover:bg-surface"
            >
              <PhoneCall className="size-4" /> Lancer l'appel
            </a>
          )}

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium">Résultat</legend>
            <div className="grid grid-cols-2 gap-2">
              {OUTCOMES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={outcome === value}
                  onClick={() => setOutcome(value)}
                  className={cn(
                    "h-10 rounded-lg border text-sm transition-colors",
                    outcome === value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border hover:bg-surface",
                  )}
                >
                  {value}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block space-y-1">
            <span className="text-xs font-medium">Note</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={5000}
              rows={3}
              placeholder="Ce qui a été dit, prochaine étape…"
              className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </label>

          <DialogFooter>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Phone className="size-4" /> Noter l'appel
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
