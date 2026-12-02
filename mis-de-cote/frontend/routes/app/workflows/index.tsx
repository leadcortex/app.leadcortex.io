// frontend/routes/app/workflows/index.tsx

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Plus, Play, Pause, Copy, Trash2, Zap, Filter, Send } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { toast } from "sonner";
import { useAppStore } from "@/lib/state/store";
import type { Workflow as WorkflowRecord } from "@/lib/data/mock-data";
import { PageHeader, Badge } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { WorkflowsSkeleton } from "@/components/skeletons";
import { FeatureNotReady } from "@/components/common/feature-not-ready";
import { FEATURES } from "@/lib/core/feature-flags";

export const Route = createFileRoute("/app/workflows/")({
  head: () => ({
    meta: [
      { title: "Workflows · LeadCortex" },
      {
        name: "description",
        content: "Vos automatisations de prospection : séquences, scoring et routage.",
      },
      { property: "og:title", content: "Workflows · LeadCortex" },
      { property: "og:description", content: "Vos automatisations de prospection." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  pendingComponent: () => <WorkflowsSkeleton />,
  component: WrappedWorkflowsPage,
});

function WrappedWorkflowsPage() {
  // Fonctionnalité en pause : le code reste en place, voir feature-flags.ts.
  if (!FEATURES.workflows) return <FeatureNotReady feature="Workflows" />;
  return <WorkflowsPage />;
}

const templates = [
  { name: "Lead scoré → séquence", desc: "Inscrit le lead dès que son score dépasse un seuil." },
  {
    name: "Réponse positive → opportunité",
    desc: "Crée une opportunité au premier signal d'achat.",
  },
  { name: "Signal détecté → Slack", desc: "Prévient l'équipe quand un signal d'intention arrive." },
];

const statusTone: Record<
  WorkflowRecord["status"],
  { label: string; tone: "success" | "warning" | "muted" }
> = {
  active: { label: "Actif", tone: "success" as const },
  paused: { label: "En pause", tone: "warning" as const },
  draft: { label: "Brouillon", tone: "muted" as const },
};

function plural(n: number, one: string, many: string) {
  return `${n} ${n > 1 ? many : one}`;
}

function WorkflowRow({ wf }: { wf: WorkflowRecord }) {
  const { toggleWorkflowStatus, duplicateWorkflow, deleteWorkflow } = useAppStore();
  const status = statusTone[wf.status];

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4">
      <div className="min-w-0 flex-[1_1_16rem]">
        <div className="flex items-center gap-2">
          <Link
            to="/app/workflows/$workflowId"
            params={{ workflowId: wf.id }}
            className="min-w-0 truncate text-sm font-medium text-foreground transition-colors hover:text-primary"
          >
            {wf.name}
          </Link>
          <Badge tone={status.tone} className="shrink-0">
            {status.label}
          </Badge>
        </div>
        <p className="mt-1 truncate text-xs text-muted-foreground tabular-nums">
          <span>Déclencheur : {wf.trigger}</span>
          <span aria-hidden> · </span>
          <span>{plural(wf.actions, "action", "actions")}</span>
          <span aria-hidden> · </span>
          <span>{plural(wf.runs, "exécution", "exécutions")}</span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Button variant="outline" size="sm" onClick={() => toggleWorkflowStatus(wf.id)}>
          {wf.status === "active" ? <Pause /> : <Play />}
          {wf.status === "active" ? "Mettre en pause" : "Activer"}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground"
          aria-label="Dupliquer"
          title="Dupliquer"
          onClick={() => {
            duplicateWorkflow(wf.id);
            toast.success("Workflow dupliqué");
          }}
        >
          <Copy />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label="Supprimer"
          title="Supprimer"
          onClick={() => {
            deleteWorkflow(wf.id);
            toast.success("Workflow supprimé");
          }}
        >
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

/** État vide : un petit schéma « déclencheur → condition → action » pour montrer l'idée. */
function WorkflowsEmpty({ onCreate }: { onCreate: () => void }) {
  const nodes = [
    { kind: "Quand", icon: Zap, label: "Un prospect atteint 8/10" },
    { kind: "Si", icon: Filter, label: "Il a un email" },
    { kind: "Alors", icon: Send, label: "L'ajouter à une séquence" },
  ];

  return (
    <section className="@container relative isolate overflow-hidden rounded-2xl border border-border bg-[radial-gradient(circle_at_1px_1px,color-mix(in_oklab,var(--foreground)_10%,transparent)_1px,transparent_0)] [background-size:20px_20px]">
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-background via-background/90 to-background/40" />
      <div className="grid items-center gap-8 px-5 py-10 @3xl:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] @3xl:gap-10 @3xl:px-12 @3xl:py-16">
        <div className="max-w-md">
          <p className="text-xs font-medium text-muted-foreground">Aucun workflow pour l'instant</p>
          <h2 className="mt-2 text-balance font-display text-3xl italic leading-tight @3xl:text-4xl">
            Laissez les tâches répétitives se faire seules.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Un workflow réagit à un événement, vérifie une condition, puis agit : inscrire un
            prospect, créer une opportunité, prévenir l'équipe.
          </p>
          <div className="mt-6">
            <Button onClick={onCreate}>
              <Plus /> Créer un workflow
            </Button>
          </div>
        </div>

        <ol aria-label="Exemple de workflow" className="space-y-0">
          {nodes.map(({ kind, icon: Icon, label }, i) => (
            <li key={kind} className="flex flex-col items-center">
              <div className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-3 shadow-sm">
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-lg",
                    i === 0 ? "bg-primary/10 text-primary" : "bg-surface text-muted-foreground",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{kind}</p>
                  <p className="truncate text-sm font-medium">{label}</p>
                </div>
              </div>
              {i < nodes.length - 1 && <span aria-hidden className="h-6 w-px bg-border" />}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function WorkflowsPage() {
  const navigate = useNavigate();
  const { workflows } = useAppStore();
  const active = workflows.filter((w) => w.status === "active").length;
  const create = () => navigate({ to: "/app/workflows/new" });

  return (
    <div className="mx-auto w-full max-w-5xl pb-10">
      <PageHeader
        eyebrow="Workflows"
        title="Vos automatisations"
        description={
          workflows.length
            ? `${plural(workflows.length, "workflow", "workflows")} · ${plural(active, "actif", "actifs")}`
            : undefined
        }
        actions={
          <Button onClick={create}>
            <Plus /> Créer un workflow
          </Button>
        }
      />

      {workflows.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {workflows.map((wf) => (
            <WorkflowRow key={wf.id} wf={wf} />
          ))}
        </ul>
      ) : (
        <WorkflowsEmpty onCreate={create} />
      )}

      <section className="mt-8 md:mt-12">
        <h2 className="text-base font-semibold">Partir d'un modèle</h2>
        <div className="mt-4 grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
          {templates.map((t) => (
            <button
              key={t.name}
              type="button"
              onClick={create}
              className="rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-surface/70"
            >
              <p className="text-[13px] font-medium">{t.name}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t.desc}</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
