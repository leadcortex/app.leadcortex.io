// frontend/components/enrichment/source-list.tsx
// Ordre des sources : une ligne par source, de haut en bas, réordonnable au clavier ou à la souris.

import { ChevronDown, ChevronUp, Plus, Trash2 } from "@/components/icons";
import { Switch } from "@/components/ui/switch";
import type { EnrichmentProvider } from "@/lib/enrichment/mock";
import { cn } from "@/lib/core/utils";
import { ProviderBadge } from "./provider-badge";

const FIELD_SHORT = {
  email: "Email",
  phone: "Téléphone",
  linkedin: "LinkedIn",
  company: "Entreprise",
} as const;

const shortName = (name: string) => name.replace(/\s+waterfall$/i, "").replace(/\.io$/i, "");

export function SourceList({
  sources,
  onToggle,
  onMove,
  onRemove,
}: {
  sources: EnrichmentProvider[];
  onToggle: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onRemove: (provider: EnrichmentProvider) => void;
}) {
  if (sources.length === 0) {
    return <p className="py-4 text-sm text-muted-foreground">Aucune source branchée.</p>;
  }

  return (
    <ol className="@container divide-y divide-border border-y border-border">
      {sources.map((p, i) => {
        const active = p.status === "connected";
        return (
          <li key={p.id} className="group flex items-center gap-3 py-3">
            <span
              className={cn(
                "w-5 shrink-0 text-center text-sm font-semibold tabular-nums",
                active ? "text-foreground" : "text-muted-foreground/50",
              )}
            >
              {i + 1}
            </span>
            <ProviderBadge
              slug={p.slug}
              size={32}
              className={cn(!active && "opacity-40 grayscale")}
            />
            <div className="min-w-0 flex-1">
              <p
                className={cn("truncate text-sm", active ? "font-medium" : "text-muted-foreground")}
              >
                {shortName(p.name)}
                {!active && <span className="ml-2 text-xs font-normal">En pause</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {p.supports.map((f) => FIELD_SHORT[f]).join(" · ")}
              </p>
            </div>
            <span className="hidden shrink-0 text-xs tabular-nums text-muted-foreground @lg:inline">
              {p.costPerLead} crédit{p.costPerLead > 1 ? "s" : ""}
            </span>
            <div className="flex shrink-0 items-center">
              <button
                type="button"
                onClick={() => onMove(p.id, -1)}
                disabled={i === 0}
                className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                aria-label={`Monter ${shortName(p.name)}`}
                title="Monter"
              >
                <ChevronUp className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => onMove(p.id, 1)}
                disabled={i === sources.length - 1}
                className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                aria-label={`Descendre ${shortName(p.name)}`}
                title="Descendre"
              >
                <ChevronDown className="size-4" />
              </button>
            </div>
            <Switch
              checked={active}
              onCheckedChange={() => onToggle(p.id)}
              aria-label={
                active ? `Mettre ${shortName(p.name)} en pause` : `Activer ${shortName(p.name)}`
              }
            />
            <button
              type="button"
              onClick={() => onRemove(p)}
              className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
              aria-label={`Retirer ${shortName(p.name)}`}
              title="Retirer cette source"
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function AvailableSources({
  sources,
  onActivate,
}: {
  sources: EnrichmentProvider[];
  onActivate: (id: string) => void;
}) {
  return (
    <ul className="divide-y divide-border">
      {sources.map((p) => (
        <li key={p.id} className="flex items-center gap-3 py-3">
          <ProviderBadge slug={p.slug} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{shortName(p.name)}</p>
            <p className="truncate text-xs text-muted-foreground">{p.description}</p>
          </div>
          <button
            type="button"
            onClick={() => onActivate(p.id)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border px-3 text-xs transition-colors hover:bg-surface"
          >
            <Plus className="size-3.5" /> Ajouter
          </button>
        </li>
      ))}
    </ul>
  );
}
