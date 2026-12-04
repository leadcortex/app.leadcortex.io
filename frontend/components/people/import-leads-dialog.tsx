// frontend/components/people/import-leads-dialog.tsx
// Import CSV : lecture et validation dans le navigateur, puis envoi par lots au
// serveur qui revalide et ignore les doublons déjà en base.

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Upload } from "@/components/icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CSV_MAX_BYTES,
  CSV_MAX_ROWS,
  parseCsv,
  prepareImport,
  type CsvImportPreview,
} from "@/lib/people/csv";
import { errorMessage } from "@/lib/people/lead-sync";
import { LEGACY_LEADS_KEY, useAppStore } from "@/lib/state/store";
import { toLeadInput, type ParsedLeadInput } from "@shared/domain/lead";

const buttonClass =
  "px-4 py-2 text-sm border border-border rounded-lg bg-background hover:bg-surface transition-colors disabled:opacity-50";
const primaryClass =
  "inline-flex items-center gap-2 px-4 py-2 text-sm bg-primary text-primary-foreground rounded-lg hover:opacity-90 disabled:opacity-50 transition-opacity";

function readLegacyLeads(): ParsedLeadInput[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LEGACY_LEADS_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((lead) => {
      const input = lead && typeof lead === "object" ? toLeadInput(lead) : null;
      return input ? [input] : [];
    });
  } catch {
    return [];
  }
}

export function ImportLeadsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { importLeads, addActivity } = useAppStore();
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<CsvImportPreview | null>(null);
  const [legacy, setLegacy] = useState<ParsedLeadInput[]>([]);
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setFileName("");
    setPreview(null);
    setProgress(null);
    setLegacy(readLegacyLeads());
  }, [open]);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > CSV_MAX_BYTES) {
      toast.error("Fichier trop lourd : 2 Mo au plus.");
      return;
    }
    setFileName(file.name);
    setPreview(prepareImport(parseCsv(await file.text())));
  };

  const run = async (inputs: ParsedLeadInput[], fromLegacy = false) => {
    if (inputs.length === 0) return;
    setProgress(0);
    try {
      const { created, duplicates } = await importLeads(inputs, setProgress);
      if (fromLegacy) localStorage.removeItem(LEGACY_LEADS_KEY);
      addActivity("Import", `${created} prospect(s) importé(s)`);
      toast.success(
        `${created} prospect${created > 1 ? "s" : ""} importé${created > 1 ? "s" : ""}`,
        {
          description: duplicates ? `${duplicates} déjà présent(s), ignoré(s).` : undefined,
        },
      );
      onOpenChange(false);
    } catch (error) {
      toast.error(
        errorMessage(error, "L'import a échoué. Les lots déjà envoyés sont enregistrés."),
      );
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const total = preview?.valid.length ?? 0;

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Importer des prospects</DialogTitle>
          <DialogDescription>
            Fichier CSV, 2 Mo et {CSV_MAX_ROWS.toLocaleString("fr-FR")} lignes au plus. Colonnes
            reconnues : nom (ou prénom et nom), poste, entreprise, email, téléphone, secteur, ville,
            LinkedIn, site web, tags, notes, étape, score.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground hover:bg-surface">
            <Upload className="size-4" />
            {fileName || "Choisir un fichier .csv"}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                void readFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>

          {preview && (
            <ul className="space-y-1 text-sm">
              <li>
                <span className="font-medium tabular-nums">{total}</span> prospect
                {total > 1 ? "s" : ""} prêt{total > 1 ? "s" : ""} à importer
              </li>
              {preview.invalid > 0 && (
                <li className="text-muted-foreground">
                  {preview.invalid} ligne(s) ignorée(s) : nom manquant ou au-delà de la limite
                </li>
              )}
              {preview.duplicatesInFile > 0 && (
                <li className="text-muted-foreground">
                  {preview.duplicatesInFile} doublon(s) dans le fichier
                </li>
              )}
              {preview.unknownHeaders.length > 0 && (
                <li className="text-muted-foreground">
                  Colonnes non reprises : {preview.unknownHeaders.slice(0, 6).join(", ")}
                </li>
              )}
              <li className="text-muted-foreground">
                Emails et liens invalides sont retirés. Les prospects déjà présents sont ignorés.
              </li>
            </ul>
          )}

          {busy && (
            <p className="text-sm tabular-nums text-muted-foreground">
              Envoi… {progress} / {total || legacy.length}
            </p>
          )}

          {!preview && legacy.length > 0 && (
            <div className="rounded-xl border border-border p-4 text-sm">
              <p>
                {legacy.length} prospect{legacy.length > 1 ? "s" : ""} enregistré
                {legacy.length > 1 ? "s" : ""} seulement dans ce navigateur (ancienne version).
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  className={buttonClass}
                  disabled={busy}
                  onClick={() => void run(legacy, true)}
                >
                  Les importer
                </button>
                <button
                  type="button"
                  className={buttonClass}
                  disabled={busy}
                  onClick={() => {
                    localStorage.removeItem(LEGACY_LEADS_KEY);
                    setLegacy([]);
                  }}
                >
                  Les effacer du navigateur
                </button>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Annuler
          </button>
          <button
            type="button"
            className={primaryClass}
            disabled={busy || total === 0}
            onClick={() => preview && void run(preview.valid)}
          >
            Importer {total > 0 ? total : ""}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
