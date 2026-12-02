// frontend/routes/app/forms/index.tsx

import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import DataTable, { type Column } from "@/components/common/data-table";
import {
  Code,
  Copy,
  Edit,
  Eye,
  EyeOff,
  FileInput,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "@/components/icons";
import { useAppStore } from "@/lib/state/store";
import type { FormItem } from "@/lib/data/mock-data";
import { CardViewSkeleton } from "@/components/skeletons";
import { ActionMenu, type ActionMenuItem } from "@/components/common/action-menu";
import { RenameDialog } from "@/components/common/rename-dialog";
import { useContextMenu } from "@/hooks/use-context-menu";
import { ContextMenu, type ContextMenuSection } from "@/components/common/context-menu";
import { ScrollbarStyles } from "@/components/people/people-table-layout";
import { embedSnippet } from "@/lib/forms/embed";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/forms/")({
  head: () => ({ meta: [{ title: "Formulaires · LeadCortex" }] }),
  pendingComponent: () => <CardViewSkeleton label="Chargement des formulaires" cards={6} />,
  component: FormsPage,
});

type Filter = "all" | FormItem["status"];

const rate = (v: string) => {
  const n = Number.parseFloat(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

function FormsPage() {
  const navigate = useNavigate();
  const {
    forms,
    toggleFormStatus,
    updateForm,
    deleteForm,
    restoreForm,
    duplicateForm,
    addActivity,
  } = useAppStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<FormItem | null>(null);

  const live = forms.filter((f) => f.status === "live").length;
  const total = forms.reduce((n, f) => n + f.submissions, 0);
  const counts: Record<Filter, number> = {
    all: forms.length,
    live,
    draft: forms.length - live,
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return forms.filter(
      (f) => (filter === "all" || f.status === filter) && (!q || f.name.toLowerCase().includes(q)),
    );
  }, [forms, filter, query]);

  const open = (f: FormItem) => navigate({ to: "/app/forms/$id", params: { id: f.id } });
  const copyCode = (f: FormItem) => {
    navigator.clipboard?.writeText(embedSnippet(f.id));
    toast.success("Code d'intégration copié");
  };
  const togglePublish = (f: FormItem) => {
    toggleFormStatus(f.id);
    toast.success(f.status === "live" ? "Formulaire repassé en brouillon" : "Formulaire en ligne");
  };
  const remove = (f: FormItem) => {
    const index = forms.findIndex((x) => x.id === f.id);
    deleteForm(f.id);
    addActivity("Formulaire supprimé", f.name);
    toast.success(`« ${f.name} » supprimé`, {
      action: { label: "Annuler", onClick: () => restoreForm(f, index) },
      duration: 6000,
    });
  };

  const rowMenu = (f: FormItem): ActionMenuItem[] => [
    { label: "Modifier", icon: Edit, onSelect: () => open(f) },
    { label: "Renommer", icon: Pencil, onSelect: () => setRenaming(f) },
    { label: "Copier le code d'intégration", icon: Code, onSelect: () => copyCode(f) },
    {
      label: f.status === "live" ? "Repasser en brouillon" : "Mettre en ligne",
      icon: f.status === "live" ? EyeOff : Eye,
      onSelect: () => togglePublish(f),
    },
    {
      label: "Dupliquer",
      icon: Copy,
      onSelect: () => {
        duplicateForm(f.id);
        toast.success(`« ${f.name} » dupliqué`);
      },
    },
    {
      label: "Supprimer",
      icon: Trash2,
      tone: "danger",
      separatorBefore: true,
      onSelect: () => remove(f),
    },
  ];

  const ctx = useContextMenu<{ id: string }>();
  const ctxForm = ctx.state ? forms.find((f) => f.id === ctx.state!.payload.id) : undefined;
  const ctxSections: ContextMenuSection[] = ctxForm
    ? [
        {
          id: "form",
          items: rowMenu(ctxForm).map((i) => ({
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
      <Link to="/app/forms/new">
        <Plus /> Créer un formulaire
      </Link>
    </Button>
  );

  const columns: Column<FormItem>[] = [
    {
      key: "name",
      header: "Formulaire",
      width: 320,
      sticky: true,
      accessor: (f) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-muted-foreground">
            <FileInput className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{f.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {f.fields?.length
                ? `${f.fields.length} champ${f.fields.length > 1 ? "s" : ""}`
                : "Champs non détaillés"}
              {f.settings?.createLead && " · crée un prospect"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Statut",
      width: 130,
      accessor: (f) => (
        <span className="inline-flex items-center gap-2 text-sm">
          <span
            className={cn(
              "size-2 rounded-full",
              f.status === "live" ? "bg-emerald-500" : "bg-muted-foreground/40",
            )}
            aria-hidden
          />
          {f.status === "live" ? "En ligne" : "Brouillon"}
        </span>
      ),
    },
    {
      key: "submissions",
      header: "Réponses",
      width: 110,
      accessor: (f) => (
        <span className="text-sm tabular-nums">{f.submissions.toLocaleString("fr-FR")}</span>
      ),
    },
    {
      key: "conversion",
      header: "Conversion",
      width: 160,
      compactHide: true,
      accessor: (f) => {
        const n = rate(f.conversion);
        if (n === null) return <span className="text-sm text-muted-foreground">Pas encore</span>;
        return (
          <div className="flex items-center gap-3">
            <span className="w-12 shrink-0 text-right text-sm tabular-nums">
              {n.toLocaleString("fr-FR")} %
            </span>
            <span className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, n * 4)}%` }}
              />
            </span>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "",
      width: 96,
      accessor: (f) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => copyCode(f)}
            className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
            aria-label="Copier le code d'intégration"
            title="Copier le code d'intégration"
          >
            <Code className="size-4" />
          </button>
          <ActionMenu items={rowMenu(f)} />
        </div>
      ),
    },
  ];

  if (forms.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[1100px] pb-10">
        <PageHeader eyebrow="Inbound" title="Vos formulaires." actions={createButton} />
        <FormsEmpty onCreate={() => navigate({ to: "/app/forms/new" })} />
      </div>
    );
  }

  const FILTERS: { id: Filter; label: string }[] = [
    { id: "all", label: "Tous" },
    { id: "live", label: "En ligne" },
    { id: "draft", label: "Brouillons" },
  ];

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6 pb-10">
      <PageHeader
        eyebrow="Inbound"
        title="Vos formulaires."
        description={`${live} en ligne sur ${forms.length} · ${total.toLocaleString("fr-FR")} réponses au total`}
        actions={createButton}
      />

      <section className="section-atelier space-y-3 p-3 md:p-4">
        <div
          role="tablist"
          aria-label="Filtrer par statut"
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
            placeholder="Rechercher un formulaire…"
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
          Aucun formulaire ne correspond.{" "}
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
          keyExtractor={(f) => f.id}
          onRowClick={open}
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
          emptyMessage="Aucun formulaire."
        />
      )}

      <ScrollbarStyles />
      {ctx.state && ctxSections.length > 0 && (
        <ContextMenu
          open
          position={{ x: ctx.state.x, y: ctx.state.y }}
          onClose={ctx.close}
          sections={ctxSections}
        />
      )}
      <RenameDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title="Renommer le formulaire"
        initialName={renaming?.name ?? ""}
        onRename={(next) => {
          if (!renaming) return;
          updateForm(renaming.id, { name: next });
          addActivity("Formulaire renommé", next);
          toast.success("Formulaire renommé");
        }}
      />
    </div>
  );
}

/** État vide : un aperçu de formulaire et ce qu'il devient dans LeadCortex. */
function FormsEmpty({ onCreate }: { onCreate: () => void }) {
  return (
    <section className="@container relative isolate overflow-hidden rounded-2xl border border-border bg-[radial-gradient(circle_at_1px_1px,color-mix(in_oklab,var(--foreground)_10%,transparent)_1px,transparent_0)] [background-size:20px_20px]">
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-background via-background/90 to-background/40" />
      <div className="grid items-center gap-8 px-5 py-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] @3xl:gap-10 @3xl:px-12 @3xl:py-16">
        <div className="max-w-md">
          <p className="text-xs font-medium text-muted-foreground">
            Aucun formulaire pour l'instant
          </p>
          <h2 className="mt-2 text-balance font-display text-3xl italic leading-tight @3xl:text-4xl">
            Chaque demande de votre site devient un prospect.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Composez votre formulaire, collez une ligne de code sur votre site. Les réponses
            arrivent dans vos prospects et peuvent lancer une séquence.
          </p>
          <div className="mt-6">
            <Button onClick={onCreate}>
              <Plus /> Créer un formulaire
            </Button>
          </div>
        </div>

        <div aria-hidden className="relative">
          <div className="space-y-3 rounded-2xl border border-border bg-background p-5 shadow-sm">
            <p className="text-sm font-semibold">Demander une démo</p>
            {["Nom complet", "Email professionnel", "Entreprise"].map((l) => (
              <div key={l} className="space-y-1">
                <p className="text-[11px] font-medium text-muted-foreground">{l}</p>
                <div className="h-8 rounded-md border border-border bg-surface/40" />
              </div>
            ))}
            <div className="flex h-9 items-center justify-center rounded-lg bg-foreground text-xs font-medium text-background">
              Envoyer
            </div>
          </div>
          <div className="absolute -bottom-4 right-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs shadow-float">
            <span className="grid size-6 place-items-center rounded-full bg-emerald-500/15 text-emerald-600">
              <Mail className="size-3.5" />
            </span>
            Nouveau prospect créé
          </div>
        </div>
      </div>
    </section>
  );
}
