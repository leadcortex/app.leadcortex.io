// frontend/components/enrichment/field-coverage.tsx
// Ce que les sources actives trouvent au mieux, champ par champ.

import type { EnrichmentProvider } from "@/lib/enrichment/mock";
import { type EnrichableField, sourcesFor } from "@/lib/enrichment/metrics";

const FIELDS: { id: EnrichableField; label: string }[] = [
  { id: "email", label: "Email" },
  { id: "phone", label: "Téléphone" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "company", label: "Entreprise" },
];

export function FieldCoverage({
  providers,
  coverage,
}: {
  providers: EnrichmentProvider[];
  coverage: Record<EnrichableField, number>;
}) {
  return (
    <ul className="space-y-3">
      {FIELDS.map(({ id, label }) => {
        const pct = coverage[id];
        const count = sourcesFor(providers, id).length;
        return (
          <li key={id} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>{label}</span>
              <span className="tabular-nums text-muted-foreground">
                {count === 0 ? "Aucune source" : `${pct} %`}
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary/70" style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
