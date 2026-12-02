// frontend/components/enrichment/enrich-launcher.tsx
// Bloc principal de la page : combien de prospects sont incomplets, et un bouton pour les compléter.

import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Loader2, Wand2 } from "@/components/icons";
import { LetterAvatar } from "@/components/ui/letter-avatar";
import type { Lead } from "@/lib/data/mock-data";
import type { EnrichmentProvider } from "@/lib/enrichment/mock";
import { cn } from "@/lib/core/utils";

export type LaunchField = "email" | "phone" | "linkedin";

const FIELDS: { id: LaunchField; label: string }[] = [
  { id: "email", label: "Email" },
  { id: "phone", label: "Téléphone" },
  { id: "linkedin", label: "LinkedIn" },
];

const missing = (lead: Lead, field: LaunchField) => !lead[field]?.trim();

/** Coût maximal : pour chaque champ manquant, la première source active qui sait le trouver. */
function estimateCredits(leads: Lead[], fields: LaunchField[], providers: EnrichmentProvider[]) {
  const active = providers
    .filter((p) => p.status === "connected")
    .sort((a, b) => a.priority - b.priority);
  let total = 0;
  for (const lead of leads) {
    for (const f of fields) {
      if (!missing(lead, f)) continue;
      total += active.find((p) => p.supports.includes(f))?.costPerLead ?? 0;
    }
  }
  return total;
}

export function EnrichLauncher({
  leads,
  providers,
  creditsLeft,
  onLaunch,
}: {
  leads: Lead[];
  providers: EnrichmentProvider[];
  creditsLeft: number;
  onLaunch: (leadIds: string[], fields: LaunchField[]) => void;
}) {
  const [fields, setFields] = useState<LaunchField[]>(["email", "phone", "linkedin"]);

  const inProgress = leads.filter((l) => l.status === "enriching");
  const idle = leads.filter((l) => l.status !== "enriching");

  const counts = useMemo(
    () =>
      Object.fromEntries(
        FIELDS.map((f) => [f.id, idle.filter((l) => missing(l, f.id)).length]),
      ) as Record<LaunchField, number>,
    [idle],
  );
  const targets = useMemo(
    () => idle.filter((l) => fields.some((f) => missing(l, f))),
    [idle, fields],
  );
  const cost = estimateCredits(targets, fields, providers);
  const hasSource = providers.some((p) => p.status === "connected");
  const tooExpensive = cost > creditsLeft;

  const toggle = (id: LaunchField) =>
    setFields((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]));

  return (
    <section className="section-atelier space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="section-atelier__title text-base">À compléter</h2>
          {targets.length === 0 && fields.length > 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Toutes vos fiches ont ces informations.
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              <span className="text-3xl font-semibold tabular-nums text-foreground">
                {targets.length}
              </span>{" "}
              prospect{targets.length > 1 ? "s" : ""} incomplet{targets.length > 1 ? "s" : ""}
            </p>
          )}
        </div>
        {targets.length > 0 && (
          <div className="flex -space-x-2" aria-hidden>
            {targets.slice(0, 5).map((l) =>
              l.avatarUrl ? (
                <img
                  key={l.id}
                  src={l.avatarUrl}
                  alt=""
                  className="size-8 rounded-full object-cover ring-2 ring-background"
                />
              ) : (
                <span key={l.id} className="rounded-full ring-2 ring-background">
                  <LetterAvatar name={l.name} size={32} shape="circle" />
                </span>
              ),
            )}
            {targets.length > 5 && (
              <span className="grid size-8 place-items-center rounded-full bg-background text-xs tabular-nums text-muted-foreground ring-2 ring-background">
                +{targets.length - 5}
              </span>
            )}
          </div>
        )}
      </div>

      <fieldset className="@container">
        <legend className="mb-2 text-[13px] font-medium">
          Chercher <span className="font-normal text-muted-foreground">· fiches sans</span>
        </legend>
        <div className="grid gap-2 @lg:grid-cols-3">
          {FIELDS.map(({ id, label }) => {
            const on = fields.includes(id);
            return (
              <button
                key={id}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(id)}
                className={cn(
                  "flex h-11 items-center gap-3 rounded-lg border px-3 text-left text-sm transition-colors",
                  on
                    ? "border-primary/50 bg-background text-foreground"
                    : "border-border bg-background/50 text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-4 shrink-0 place-items-center rounded border",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-border",
                  )}
                >
                  {on && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <span
                  className="shrink-0 text-xs tabular-nums text-muted-foreground"
                  aria-label={`${counts[id]} fiche${counts[id] > 1 ? "s" : ""} sans ${label}`}
                >
                  {counts[id]}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
        <p className={cn("text-xs", tooExpensive ? "text-destructive" : "text-muted-foreground")}>
          {!hasSource
            ? "Activez une source pour lancer une recherche."
            : tooExpensive
              ? `Il faut jusqu'à ${cost} crédits, il en reste ${creditsLeft}.`
              : targets.length === 0
                ? ""
                : `Au plus ${cost} crédit${cost > 1 ? "s" : ""}, débités seulement si une source trouve.`}
        </p>
        <button
          type="button"
          disabled={!hasSource || targets.length === 0 || fields.length === 0 || tooExpensive}
          onClick={() =>
            onLaunch(
              targets.map((l) => l.id),
              fields,
            )
          }
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Wand2 className="size-4" />
          {targets.length === 0
            ? "Rien à enrichir"
            : `Enrichir ${targets.length} prospect${targets.length > 1 ? "s" : ""}`}
        </button>
      </div>

      {inProgress.length > 0 && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          {inProgress.length} en cours ·{" "}
          <Link to="/app/people" className="text-primary hover:underline">
            Voir dans Prospects
          </Link>
        </p>
      )}
    </section>
  );
}
