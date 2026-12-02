// frontend/components/enrichment/enrichment-log.tsx

import { CheckCircle2, CircleSlash, XCircle } from "@/components/icons";
import type { EnrichmentJob } from "@/lib/enrichment/mock";
import { cn } from "@/lib/core/utils";
import { ProviderBadge } from "./provider-badge";

const STATUS = {
  success: { label: "Trouvé", icon: CheckCircle2, className: "text-emerald-600" },
  failed: { label: "Rien trouvé", icon: XCircle, className: "text-destructive" },
  skipped: { label: "Ignoré", icon: CircleSlash, className: "text-muted-foreground" },
};

const FIELD = {
  email: "Email",
  phone: "Téléphone",
  linkedin: "LinkedIn",
  company: "Entreprise",
  full: "Fiche complète",
} as const;

function relative(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60_000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

export function EnrichmentLog({
  jobs,
  emptyLabel = "Aucun enrichissement sur la période.",
}: {
  jobs: EnrichmentJob[];
  emptyLabel?: string;
}) {
  if (jobs.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <ul className="divide-y divide-border">
      {jobs.map((job) => {
        const st = STATUS[job.status];
        const Icon = st.icon;
        return (
          <li key={job.id} className="flex items-center gap-3 py-3">
            <Icon className={cn("size-4 shrink-0", st.className)} aria-label={st.label} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                <span className="font-medium">{job.leadName}</span>
                <span className="text-muted-foreground"> · {job.company}</span>
              </p>
              <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                {FIELD[job.field]} · {st.label.toLowerCase()}
                {job.status === "success" && (
                  <>
                    {" "}
                    via{" "}
                    <ProviderBadge slug={job.providerName.toLowerCase()} size={14} ring={false} />
                    {job.providerName}
                  </>
                )}
              </p>
            </div>
            <div className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
              <p>{relative(job.timestamp)}</p>
              {job.cost > 0 && (
                <p>
                  -{job.cost} crédit{job.cost > 1 ? "s" : ""}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
