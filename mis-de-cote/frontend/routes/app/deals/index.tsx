// frontend/routes/app/deals/index.tsx

import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/common/ui-primitives";
import DataTable, { type Column } from "@/components/common/data-table";
import { Button } from "@/components/ui/button";
import { Plus, ArrowRight, Eye, Trophy, XCircle, Trash2, Search, X } from "@/components/icons";
import { useAppStore } from "@/lib/state/store";
import type { Deal } from "@/lib/data/mock-data";
import { DealsPageSkeleton } from "@/components/skeletons";
import { ActionMenu, type ActionMenuItem } from "@/components/common/action-menu";
import { CompanyLogo } from "@/components/company-logo";
import { useContextMenu } from "@/hooks/use-context-menu";
import { ContextMenu, type ContextMenuSection } from "@/components/common/context-menu";
import { ScrollbarStyles } from "@/components/people/people-table-layout";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/deals/")({
  head: () => ({ meta: [{ title: "Opportunités · LeadCortex" }] }),
  pendingComponent: () => <DealsPageSkeleton />,
  component: DealsPage,
});

const STAGES: { key: Deal["stage"]; label: string; dot: string }[] = [
  { key: "qualified", label: "Qualifiées", dot: "bg-sky-500" },
  { key: "proposal", label: "Proposition", dot: "bg-violet-500" },
  { key: "negotiation", label: "Négociation", dot: "bg-amber-500" },
  { key: "won", label: "Gagnées", dot: "bg-emerald-500" },
  { key: "lost", label: "Perdues", dot: "bg-muted-foreground/40" },
];
const STAGE = Object.fromEntries(STAGES.map((s) => [s.key, s])) as Record<
  Deal["stage"],
  (typeof STAGES)[number]
>;
const STAGE_SINGULAR: Record<Deal["stage"], string> = {
  qualified: "Qualifiée",
  proposal: "Proposition",
  negotiation: "Négociation",
  won: "Gagnée",
  lost: "Perdue",
};

type Filter = "open" | "won" | "lost" | "all";

const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const compactEuros = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M€`
    : n >= 1000
      ? `${Math.round(n / 1000).toLocaleString("fr-FR")} k€`
      : euros(n);
const known = (v?: string) => (v && v.trim() && v !== "—" ? v : "");
const isOpen = (d: Deal) => d.stage !== "won" && d.stage !== "lost";

function DealsPage() {
  const navigate = useNavigate();
  const { deals, advanceDealStage, updateDeal, deleteDeal, restoreDeal, addActivity } =
    useAppStore();
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");

  const open = deals.filter(isOpen);
  const openSum = open.reduce((n, d) => n + d.amount, 0);
  const weighted = open.reduce((n, d) => n + (d.amount * d.probability) / 100, 0);
  const wonSum = deals.filter((d) => d.stage === "won").reduce((n, d) => n + d.amount, 0);

  const counts: Record<Filter, number> = {
    open: open.length,
    won: deals.filter((d) => d.stage === "won").length,
    lost: deals.filter((d) => d.stage === "lost").length,
    all: deals.length,
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deals.filter(
      (d) =>
        (filter === "all" ||
          (filter === "open" && isOpen(d)) ||
          (filter !== "open" && d.stage === filter)) &&
        (!q || [d.name, d.company, d.contact].some((v) => v.toLowerCase().includes(q))),
    );
  }, [deals, filter, query]);

  const advance = (d: Deal) => {
    advanceDealStage(d.id);
    addActivity("Étape avancée", d.name);
    toast.success(`${d.name} passe à l'étape suivante`);
  };
  const close = (d: Deal, stage: "won" | "lost") => {
    updateDeal(d.id, { stage, probability: stage === "won" ? 100 : 0 });
    addActivity(stage === "won" ? "Opportunité gagnée" : "Opportunité perdue", d.name);
    toast.success(stage === "won" ? `${d.name} gagnée` : `${d.name} marquée perdue`);
  };
  const remove = (d: Deal) => {
    const index = deals.findIndex((x) => x.id === d.id);
    deleteDeal(d.id);
    addActivity("Opportunité supprimée", d.name);
    toast.success(`« ${d.name} » supprimée`, {
      action: { label: "Annuler", onClick: () => restoreDeal(d, index) },
      duration: 6000,
    });
  };

  const rowMenu = (d: Deal): ActionMenuItem[] => [
    {
      label: "Ouvrir",
      icon: Eye,
      onSelect: () => navigate({ to: "/app/deals/$id", params: { id: d.id } }),
    },
    ...(isOpen(d)
      ? [
          ...(d.stage !== "negotiation"
            ? [{ label: "Étape suivante", icon: ArrowRight, onSelect: () => advance(d) }]
            : []),
          { label: "Marquer gagnée", icon: Trophy, onSelect: () => close(d, "won") },
          { label: "Marquer perdue", icon: XCircle, onSelect: () => close(d, "lost") },
        ]
      : [
          {
            label: "Rouvrir",
            icon: ArrowRight,
            onSelect: () => updateDeal(d.id, { stage: "negotiation", probability: 75 }),
          },
        ]),
    {
      label: "Supprimer",
      icon: Trash2,
      tone: "danger",
      separatorBefore: true,
      onSelect: () => remove(d),
    },
  ];

  const ctx = useContextMenu<{ id: string }>();
  const ctxDeal = ctx.state ? deals.find((d) => d.id === ctx.state!.payload.id) : undefined;
  const ctxSections: ContextMenuSection[] = ctxDeal
    ? [
        {
          id: "deal",
          items: rowMenu(ctxDeal).map((i) => ({
            id: i.label,
            label: i.label,
            icon: i.icon,
            tone: i.tone,
            separatorBefore: i.separatorBefore,
            onSelect: i.onSelect,
          })),
        },
      ]
    : [];

  const createButton = (
    <Button asChild>
      <Link to="/app/deals/new">
        <Plus /> Nouvelle opportunité
      </Link>
    </Button>
  );

  const columns: Column<Deal>[] = [
    {
      key: "name",
      header: "Opportunité",
      width: 300,
      sticky: true,
      accessor: (d) => (
        <div className="flex min-w-0 items-center gap-3">
          <CompanyLogo name={known(d.company) || d.name} size={28} className="shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{d.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {[known(d.company), known(d.contact)].filter(Boolean).join(" · ") ||
                "Entreprise à définir"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "stage",
      header: "Étape",
      width: 140,
      accessor: (d) => (
        <span className="inline-flex items-center gap-2 text-sm">
          <span className={cn("size-2 rounded-full", STAGE[d.stage].dot)} aria-hidden />
          {STAGE_SINGULAR[d.stage]}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Montant",
      width: 120,
      accessor: (d) => <span className="text-sm font-medium tabular-nums">{euros(d.amount)}</span>,
    },
    {
      key: "probability",
      header: "Chance",
      width: 150,
      compactHide: true,
      accessor: (d) => (
        <div className="flex items-center gap-3">
          <span className="w-10 shrink-0 text-right text-sm tabular-nums">{d.probability} %</span>
          <span className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${d.probability}%` }}
            />
          </span>
        </div>
      ),
    },
    {
      key: "close",
      header: "Clôture",
      width: 110,
      accessor: (d) => <span className="text-sm text-muted-foreground">{d.close}</span>,
    },
    {
      key: "actions",
      header: "",
      width: 96,
      accessor: (d) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {isOpen(d) && d.stage !== "negotiation" && (
            <button
              type="button"
              onClick={() => advance(d)}
              className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
              aria-label="Étape suivante"
              title="Étape suivante"
            >
              <ArrowRight className="size-4" />
            </button>
          )}
          <ActionMenu items={rowMenu(d)} />
        </div>
      ),
    },
  ];

  if (deals.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[1100px] pb-10">
        <PageHeader eyebrow="Gagner" title="Vos opportunités." actions={createButton} />
        <DealsEmpty onCreate={() => navigate({ to: "/app/deals/new" })} />
      </div>
    );
  }

  const FILTERS: { id: Filter; label: string }[] = [
    { id: "open", label: "En cours" },
    { id: "won", label: "Gagnées" },
    { id: "lost", label: "Perdues" },
    { id: "all", label: "Toutes" },
  ];

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-8 pb-10">
      <PageHeader
        eyebrow="Gagner"
        title="Vos opportunités."
        description={`${open.length} en cours pour ${euros(openSum)} · ${euros(weighted)} pondérés · ${euros(wonSum)} gagnés`}
        actions={createButton}
      />

      <section
        aria-label="Pipeline"
        className="@container force-visible-scrollbar -mx-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0"
      >
        <ol className="grid min-w-[880px] grid-cols-5 gap-3 @4xl:min-w-0">
          {STAGES.map((s) => {
            const items = deals.filter((d) => d.stage === s.key);
            const sum = items.reduce((n, d) => n + d.amount, 0);
            const share = openSum > 0 && isOpen({ stage: s.key } as Deal) ? sum / openSum : 0;
            return (
              <li
                key={s.key}
                className="flex min-h-[220px] flex-col rounded-2xl border border-border bg-surface/30"
              >
                <header className="space-y-2 px-3 pb-3 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-[13px] font-semibold">
                      <span className={cn("size-2 rounded-full", s.dot)} aria-hidden />
                      {s.label}
                    </h2>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {items.length}
                    </span>
                  </div>
                  <p className="text-lg font-semibold tabular-nums">{compactEuros(sum)}</p>
                  {isOpen({ stage: s.key } as Deal) && (
                    <div className="h-1 overflow-hidden rounded-full bg-secondary">
                      <div
                        className={cn("h-full rounded-full", s.dot)}
                        style={{ width: `${share * 100}%` }}
                      />
                    </div>
                  )}
                </header>
                <div className="flex-1 space-y-2 px-2 pb-2">
                  {items.slice(0, 4).map((d) => (
                    <Link
                      key={d.id}
                      to="/app/deals/$id"
                      params={{ id: d.id }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        ctx.open(e.clientX, e.clientY, { id: d.id });
                      }}
                      className="block rounded-xl border border-border bg-background p-3 transition-colors hover:border-primary/30"
                    >
                      <div className="flex items-start gap-2">
                        <CompanyLogo
                          name={known(d.company) || d.name}
                          size={20}
                          className="mt-0.5 shrink-0"
                        />
                        <p className="line-clamp-2 min-w-0 text-[13px] font-medium leading-snug">
                          {d.name}
                        </p>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between gap-2">
                        <p className="text-[13px] font-semibold tabular-nums">{euros(d.amount)}</p>
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {d.close}
                        </span>
                      </div>
                    </Link>
                  ))}
                  {items.length > 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilter(s.key === "won" ? "won" : s.key === "lost" ? "lost" : "open");
                        document
                          .getElementById("deals-table")
                          ?.scrollIntoView({ behavior: "smooth" });
                      }}
                      className="w-full rounded-lg py-1.5 text-xs text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                    >
                      + {items.length - 4} autres
                    </button>
                  )}
                  {items.length === 0 && (
                    <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                      Aucune
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section id="deals-table" className="space-y-4">
        <div className="section-atelier space-y-3 p-3 md:p-4">
          <div
            role="tablist"
            aria-label="Filtrer"
            className="scrollbar-hide flex max-w-full gap-1 overflow-x-auto rounded-lg border border-border bg-surface/40 p-1 sm:inline-flex"
          >
            {FILTERS.map((f) => {
              const on = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-sm transition-colors",
                    on
                      ? "bg-background font-medium text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {f.label}
                  <span className="text-xs tabular-nums text-muted-foreground">{counts[f.id]}</span>
                </button>
              );
            })}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher par opportunité, entreprise ou contact…"
              className="h-12 w-full rounded-xl border border-border bg-background pl-12 pr-12 text-sm shadow-[0_2px_0_var(--border)] transition-all focus:translate-y-[2px] focus:border-primary/40 focus:shadow-none focus:outline-none focus:ring-2 focus:ring-primary/20 md:text-base"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                aria-label="Effacer la recherche"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            Aucune opportunité ne correspond.{" "}
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
              className="text-primary hover:underline"
            >
              Tout afficher
            </button>
          </p>
        ) : (
          <DataTable
            data={visible}
            columns={columns}
            keyExtractor={(d) => d.id}
            onRowClick={(d) => navigate({ to: "/app/deals/$id", params: { id: d.id } })}
            onRowContextMenu={(e, id) => {
              e.preventDefault();
              e.stopPropagation();
              ctx.open(e.clientX, e.clientY, { id });
            }}
            pageSize={10}
            showSearch={false}
            comfortable
            disableHorizontalScroll={false}
            forceVisibleScrollbar
            emptyMessage="Aucune opportunité."
          />
        )}
      </section>

      <ScrollbarStyles />
      {ctx.state && ctxSections.length > 0 && (
        <ContextMenu
          open
          position={{ x: ctx.state.x, y: ctx.state.y }}
          onClose={ctx.close}
          sections={ctxSections}
        />
      )}
    </div>
  );
}

/** État vide : un mini pipeline pour montrer à quoi servira la page. */
function DealsEmpty({ onCreate }: { onCreate: () => void }) {
  const example = [
    { stage: "Qualifiée", dot: "bg-sky-500", amount: "12 k€", width: "w-1/4" },
    { stage: "Proposition", dot: "bg-violet-500", amount: "28 k€", width: "w-1/2" },
    { stage: "Négociation", dot: "bg-amber-500", amount: "45 k€", width: "w-3/4" },
  ];
  return (
    <section className="@container relative isolate overflow-hidden rounded-2xl border border-border bg-[radial-gradient(circle_at_1px_1px,color-mix(in_oklab,var(--foreground)_10%,transparent)_1px,transparent_0)] [background-size:20px_20px]">
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-background via-background/90 to-background/40" />
      <div className="grid items-center gap-8 px-5 py-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] @3xl:gap-10 @3xl:px-12 @3xl:py-16">
        <div className="max-w-md">
          <p className="text-xs font-medium text-muted-foreground">
            Aucune opportunité pour l'instant
          </p>
          <h2 className="mt-2 text-balance font-display text-3xl italic leading-tight @3xl:text-4xl">
            Suivez chaque affaire jusqu'à la signature.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Notez le montant, la chance de signer et la date prévue. Le pipeline calcule ce qui peut
            vraiment rentrer ce trimestre.
          </p>
          <div className="mt-6">
            <Button onClick={onCreate}>
              <Plus /> Créer une opportunité
            </Button>
          </div>
        </div>
        <ol
          aria-label="Exemple de pipeline"
          className="space-y-3 rounded-2xl border border-border bg-background/90 p-4 shadow-sm backdrop-blur"
        >
          {example.map((e) => (
            <li key={e.stage} className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", e.dot)} aria-hidden />
                  {e.stage}
                </span>
                <span className="font-semibold tabular-nums">{e.amount}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className={cn("h-full rounded-full", e.dot, e.width)} />
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
