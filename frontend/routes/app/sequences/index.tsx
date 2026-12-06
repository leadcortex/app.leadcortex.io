// frontend/routes/app/sequences/index.tsx

import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import DataTable, { type Column } from "@/components/common/data-table";
import {
  Plus,
  Play,
  Pause,
  Mail,
  Linkedin,
  Phone,
  Copy,
  Trash2,
  Pencil,
  Edit,
  Eye,
  Search,
  X,
} from "@/components/icons";
import { toast } from "sonner";
import { useAppStore, type Sequence } from "@/lib/state/store";
import { SequencesListSkeleton } from "@/components/skeletons";
import { ActionMenu } from "@/components/common/action-menu";
import { cn } from "@/lib/core/utils";
import { useContextMenu } from "@/hooks/use-context-menu";
import { ContextMenu, type ContextMenuSection } from "@/components/common/context-menu";
import { ScrollbarStyles } from "@/components/people/people-table-layout";
import { RenameDialog } from "@/components/common/rename-dialog";

export const Route = createFileRoute("/app/sequences/")({
  head: () => ({
    meta: [
      { title: "Séquences · LeadCortex" },
      {
        name: "description",
        content: "Vos séquences de prospection : étapes, rythme d’envoi, ouvertures et réponses.",
      },
      { property: "og:title", content: "Séquences · LeadCortex" },
      {
        property: "og:description",
        content: "Vos séquences de prospection par email, LinkedIn et téléphone.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  pendingComponent: () => <SequencesListSkeleton />,
  component: SequencesPage,
});

const CHANNEL_ICON = { email: Mail, linkedin: Linkedin, call: Phone } as const;
const CHANNEL_LABEL = { email: "Email", linkedin: "LinkedIn", call: "Appel" } as const;

type StatusFilter = "all" | Sequence["status"];

const STATUS: Record<Sequence["status"], { label: string; dot: string }> = {
  active: { label: "Active", dot: "bg-primary" },
  paused: { label: "En pause", dot: "bg-muted-foreground" },
  draft: { label: "Brouillon", dot: "bg-muted-foreground/40" },
};

const pct = (v: string) => Math.max(0, Math.min(100, Number.parseFloat(v) || 0));

function RateCell({ value, tone }: { value: string; tone: "muted" | "primary" }) {
  const n = pct(value);
  return (
    <div className="flex items-center gap-3">
      <span className="w-10 shrink-0 text-right text-sm tabular-nums">{n} %</span>
      <span className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
        <span
          className={cn(
            "block h-full rounded-full",
            tone === "primary" ? "bg-primary" : "bg-foreground/30",
          )}
          style={{ width: `${n}%` }}
        />
      </span>
    </div>
  );
}

function SequencesPage() {
  const navigate = useNavigate();
  const {
    sequences,
    toggleSequenceStatus,
    addActivity,
    duplicateSequence,
    deleteSequence,
    restoreSequence,
    updateSequence,
  } = useAppStore();

  const [status, setStatus] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<Sequence | null>(null);

  const counts = useMemo(
    () => ({
      all: sequences.length,
      active: sequences.filter((s) => s.status === "active").length,
      paused: sequences.filter((s) => s.status === "paused").length,
      draft: sequences.filter((s) => s.status === "draft").length,
    }),
    [sequences],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sequences.filter(
      (s) =>
        (status === "all" || s.status === status) &&
        (!q ||
          s.name.toLowerCase().includes(q) ||
          (s.audience ?? "").toLowerCase().includes(q) ||
          (s.tags ?? []).some((t) => t.toLowerCase().includes(q))),
    );
  }, [sequences, status, query]);

  const totalLeads = sequences
    .filter((s) => s.status === "active")
    .reduce((n, s) => n + s.leads, 0);

  const toggleStatus = (row: Sequence) => {
    toggleSequenceStatus(row.id);
    const next = row.status === "active" ? "en pause" : "activée";
    toast.success(`Séquence ${next}`);
    addActivity("Séquence " + next, row.name);
  };

  const rowMenu = (row: Sequence) => [
    {
      label: "Ouvrir",
      icon: Eye,
      onSelect: () => navigate({ to: "/app/sequences/$id", params: { id: row.id } }),
    },
    {
      label: "Renommer",
      icon: Pencil,
      onSelect: () => setRenaming(row),
    },
    {
      label: "Modifier",
      icon: Edit,
      onSelect: () => navigate({ to: "/app/sequences/$id/edit", params: { id: row.id } }),
    },
    {
      label: "Dupliquer",
      icon: Copy,
      onSelect: () => {
        duplicateSequence(row.id);
        toast.success(`« ${row.name} » dupliquée`);
      },
    },
    {
      label: row.status === "active" ? "Mettre en pause" : "Activer",
      icon: row.status === "active" ? Pause : Play,
      onSelect: () => toggleStatus(row),
    },
    {
      label: "Supprimer",
      icon: Trash2,
      tone: "danger" as const,
      separatorBefore: true,
      onSelect: () => removeSequence(row),
    },
  ];

  // Suppression directe, rattrapable pendant quelques secondes.
  const removeSequence = (row: Sequence) => {
    const index = sequences.findIndex((s) => s.id === row.id);
    deleteSequence(row.id);
    addActivity("Séquence supprimée", row.name);
    toast.success(`« ${row.name} » supprimée`, {
      action: { label: "Annuler", onClick: () => restoreSequence(row, index) },
      duration: 6000,
    });
  };

  const ctx = useContextMenu<{ id: string }>();
  const ctxRow = ctx.state ? sequences.find((s) => s.id === ctx.state!.payload.id) : undefined;
  const ctxSections: ContextMenuSection[] = ctxRow
    ? [
        {
          id: "row",
          items: rowMenu(ctxRow).map((item) => ({
            id: item.label,
            label: item.label,
            icon: item.icon,
            tone: item.tone,
            separatorBefore: item.separatorBefore,
            onSelect: item.onSelect,
          })),
        },
      ]
    : [];

  const newButton = (
    <Button asChild>
      <Link to="/app/sequences/new">
        <Plus /> Nouvelle séquence
      </Link>
    </Button>
  );

  const columns: Column<Sequence>[] = [
    {
      key: "name",
      header: "Séquence",
      width: 300,
      sticky: true,
      accessor: (row) => {
        const detail = row.stepsDetail ?? [];
        const channels = Array.from(new Set(detail.map((s) => s.type)));
        const days = detail.reduce((m, s) => Math.max(m, s.delay), 0);
        return (
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{row.name}</p>
            <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
              {channels.length > 0 && (
                <span className="flex items-center gap-1" aria-hidden>
                  {channels.map((c) => {
                    const Icon = CHANNEL_ICON[c];
                    return <Icon key={c} className="size-3.5" />;
                  })}
                </span>
              )}
              <span className="truncate tabular-nums">
                {row.steps} étape{row.steps > 1 ? "s" : ""}
                {days > 0 && ` · ${days} jours`}
                {channels.length > 0 && ` · ${channels.map((c) => CHANNEL_LABEL[c]).join(", ")}`}
              </span>
            </p>
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Statut",
      width: 130,
      accessor: (row) => (
        <span className="inline-flex items-center gap-2 text-sm">
          <span className={cn("size-2 rounded-full", STATUS[row.status].dot)} aria-hidden />
          {STATUS[row.status].label}
        </span>
      ),
    },
    {
      key: "leads",
      header: "Prospects",
      width: 100,
      accessor: (row) => <span className="text-sm tabular-nums">{row.leads}</span>,
    },
    {
      key: "opens",
      header: "Ouvertures",
      width: 140,
      compactHide: true,
      accessor: (row) => <RateCell value={row.opens} tone="muted" />,
    },
    {
      key: "replies",
      header: "Réponses",
      width: 140,
      accessor: (row) => <RateCell value={row.replies} tone="primary" />,
    },
    {
      key: "actions",
      header: "",
      width: 96,
      accessor: (row) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => toggleStatus(row)}
            className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
            aria-label={row.status === "active" ? "Mettre en pause" : "Activer"}
            title={row.status === "active" ? "Mettre en pause" : "Activer"}
          >
            {row.status === "active" ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <ActionMenu items={rowMenu(row)} />
        </div>
      ),
    },
  ];

  if (sequences.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[1100px] pb-10">
        <PageHeader eyebrow="Engager" title="Vos séquences." actions={newButton} />
        <SequencesEmpty onCreate={() => navigate({ to: "/app/sequences/new" })} />
      </div>
    );
  }

  const FILTERS: { id: StatusFilter; label: string }[] = [
    { id: "all", label: "Toutes" },
    { id: "active", label: "Actives" },
    { id: "paused", label: "En pause" },
    { id: "draft", label: "Brouillons" },
  ];

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6 pb-10">
      <PageHeader
        eyebrow="Engager"
        title="Vos séquences."
        description={`${counts.active} active${counts.active > 1 ? "s" : ""} sur ${counts.all} · ${totalLeads} prospects en cours`}
        actions={newButton}
      />

      <section className="section-atelier space-y-3 p-3 md:p-4">
        <div
          role="tablist"
          aria-label="Filtrer par statut"
          className="scrollbar-hide flex max-w-full gap-1 overflow-x-auto rounded-lg border border-border bg-surface/40 p-1 sm:inline-flex"
        >
          {FILTERS.map((f) => {
            const on = status === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setStatus(f.id)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-md px-3 text-sm transition-colors",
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
            placeholder="Rechercher une séquence par nom, audience ou tag…"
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
      </section>

      {visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Aucune séquence ne correspond.{" "}
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setStatus("all");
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
          keyExtractor={(row) => row.id}
          onRowClick={(row) => navigate({ to: "/app/sequences/$id", params: { id: row.id } })}
          pageSize={10}
          showSearch={false}
          comfortable
          disableHorizontalScroll={false}
          forceVisibleScrollbar
          onRowContextMenu={(e, id) => {
            e.preventDefault();
            e.stopPropagation();
            ctx.open(e.clientX, e.clientY, { id });
          }}
          emptyMessage="Aucune séquence."
        />
      )}

      <ScrollbarStyles />
      <RenameDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title="Renommer la séquence"
        initialName={renaming?.name ?? ""}
        onRename={(next) => {
          if (!renaming) return;
          updateSequence(renaming.id, { name: next });
          addActivity("Séquence renommée", next);
          toast.success("Séquence renommée");
        }}
      />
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

/** État vide : un aperçu d'une séquence type sur l'illustration de la section. */
function SequencesEmpty({ onCreate }: { onCreate: () => void }) {
  const preview = [
    { icon: Mail, day: "J0", label: "Premier email" },
    { icon: Linkedin, day: "J+3", label: "Invitation LinkedIn" },
    { icon: Mail, day: "J+6", label: "Relance courte" },
    { icon: Phone, day: "J+10", label: "Appel" },
  ];

  return (
    <section className="@container relative isolate overflow-hidden rounded-2xl border border-border">
      <img
        src="/images/app/sequences.webp"
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover opacity-25"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-background/40 via-background/70 to-background" />

      <div className="grid items-center gap-8 px-5 py-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] @3xl:gap-10 @3xl:px-12 @3xl:py-16">
        <div className="max-w-md">
          <p className="text-xs font-medium text-muted-foreground">
            Aucune séquence pour l'instant
          </p>
          <h2 className="mt-2 text-balance font-display text-3xl italic leading-tight @3xl:text-4xl">
            Écrivez une fois, relancez sans y penser.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Enchaînez emails, messages LinkedIn et appels sur plusieurs jours. Par défaut, la
            séquence s'arrête dès qu'un prospect répond.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={onCreate}>
              <Plus /> Créer une séquence
            </Button>
          </div>
        </div>

        <ol
          aria-label="Exemple de séquence"
          className="relative space-y-3 rounded-2xl border border-border bg-background/90 p-4 shadow-sm backdrop-blur"
        >
          <span aria-hidden className="absolute bottom-8 left-[2.15rem] top-8 w-px bg-border" />
          {preview.map(({ icon: Icon, day, label }) => (
            <li key={day} className="relative flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-background text-muted-foreground">
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
              <span className="shrink-0 rounded-md bg-surface px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                {day}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
