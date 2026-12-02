// frontend/routes/app/sequences/$id.tsx

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { useAppStore, type Sequence } from "@/lib/state/store";
import {
  ArrowLeft,
  Play,
  Pause,
  Pencil,
  Edit,
  Copy,
  Trash2,
  Mail,
  Linkedin,
  Phone,
} from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { DetailViewSkeleton } from "@/components/skeletons";
import { ActionMenu } from "@/components/common/action-menu";
import { RenameDialog } from "@/components/common/rename-dialog";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/sequences/$id")({
  head: () => ({
    meta: [{ title: "Séquence · LeadCortex" }],
  }),
  pendingComponent: () => <DetailViewSkeleton />,
  component: SequencesDetailPage,
});

const CHANNEL = {
  email: { label: "Email", icon: Mail },
  linkedin: { label: "LinkedIn", icon: Linkedin },
  call: { label: "Appel", icon: Phone },
} as const;

const STATUS_LABEL: Record<Sequence["status"], string> = {
  active: "Active",
  paused: "En pause",
  draft: "Brouillon",
};

const dayLabel = (d: number) => (d === 0 ? "J0" : `J+${d}`);
const pct = (v: string) => Math.max(0, Math.min(100, Number.parseFloat(v) || 0));

function SequencesDetailPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const {
    sequences,
    toggleSequenceStatus,
    updateSequence,
    duplicateSequence,
    deleteSequence,
    restoreSequence,
    addActivity,
  } = useAppStore();
  const sequence = sequences.find((s) => s.id === id);
  const [activeTab, setActiveTab] = useState<"overview" | "steps" | "analytics">("overview");
  const [renameOpen, setRenameOpen] = useState(false);

  if (!sequence) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-lg font-semibold">Séquence introuvable</h1>
        <p className="mt-2 text-sm text-muted-foreground">Elle a peut-être été supprimée.</p>
        <Button variant="outline" className="mt-6" asChild>
          <Link to="/app/sequences">
            <ArrowLeft /> Retour aux séquences
          </Link>
        </Button>
      </div>
    );
  }

  const isActive = sequence.status === "active";
  const steps = [...(sequence.stepsDetail ?? [])].sort((a, b) => a.delay - b.delay);

  const rename = (next: string) => {
    updateSequence(sequence.id, { name: next });
    addActivity("Séquence renommée", next);
    toast.success("Séquence renommée");
  };

  const remove = () => {
    const index = sequences.findIndex((s) => s.id === sequence.id);
    const saved = sequence;
    deleteSequence(sequence.id);
    addActivity("Séquence supprimée", saved.name);
    toast.success(`« ${saved.name} » supprimée`, {
      action: {
        label: "Annuler",
        onClick: () => {
          restoreSequence(saved, index);
          navigate({ to: "/app/sequences/$id", params: { id: saved.id } });
        },
      },
      duration: 6000,
    });
    navigate({ to: "/app/sequences" });
  };

  return (
    <div className="mx-auto w-full max-w-[1100px] pb-10">
      <Link
        to="/app/sequences"
        className="mb-4 inline-flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Séquences
      </Link>

      <PageHeader
        eyebrow={`Séquence · ${STATUS_LABEL[sequence.status].toLowerCase()}`}
        title={sequence.name}
        description={`${sequence.leads} prospect${sequence.leads > 1 ? "s" : ""} · ${pct(sequence.replies)} % de réponses`}
        actions={
          <>
            <Button
              variant={isActive ? "outline" : "default"}
              onClick={() => {
                toggleSequenceStatus(sequence.id);
                toast.success(isActive ? "Séquence mise en pause" : "Séquence activée");
              }}
            >
              {isActive ? <Pause /> : <Play />}
              {isActive ? "Mettre en pause" : "Activer"}
            </Button>
            <Button variant="outline" asChild>
              <Link to="/app/sequences/$id/edit" params={{ id: sequence.id }}>
                <Edit /> Modifier
              </Link>
            </Button>
            <ActionMenu
              title="Plus d'actions"
              items={[
                { label: "Renommer", icon: Pencil, onSelect: () => setRenameOpen(true) },
                {
                  label: "Dupliquer",
                  icon: Copy,
                  onSelect: () => {
                    duplicateSequence(sequence.id);
                    toast.success(`« ${sequence.name} » dupliquée`);
                  },
                },
                {
                  label: "Supprimer",
                  icon: Trash2,
                  tone: "danger",
                  separatorBefore: true,
                  onSelect: remove,
                },
              ]}
            />
          </>
        }
      />

      <div
        role="tablist"
        className="scrollbar-hide mb-6 flex max-w-full gap-6 overflow-x-auto border-b border-border md:mb-8"
      >
        {(["overview", "steps", "analytics"] as const).map((tab) => {
          const labels = { overview: "Aperçu", steps: "Étapes", analytics: "Résultats" };
          const on = activeTab === tab;
          return (
            <button
              key={tab}
              role="tab"
              aria-selected={on}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 pb-3 text-sm font-medium transition-colors",
                on
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {labels[tab]}
              {tab === "steps" && (
                <span className="text-xs font-normal tabular-nums text-muted-foreground">
                  {sequence.steps}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "overview" && <OverviewTab sequence={sequence} steps={steps} />}
      {activeTab === "steps" && <StepsTab steps={steps} />}
      {activeTab === "analytics" && <ResultsTab sequence={sequence} />}

      <RenameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title="Renommer la séquence"
        initialName={sequence.name}
        onRename={rename}
      />
    </div>
  );
}

function OverviewTab({
  sequence,
  steps,
}: {
  sequence: Sequence;
  steps: NonNullable<Sequence["stepsDetail"]>;
}) {
  const channels = Array.from(new Set(steps.map((s) => CHANNEL[s.type].label)));
  const days = steps.reduce((m, s) => Math.max(m, s.delay), 0);
  const s = sequence.settings;
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Statut", value: STATUS_LABEL[sequence.status] },
    { label: "Objectif", value: sequence.objective },
    { label: "Audience", value: sequence.audience },
    { label: "Canaux", value: channels.join(", ") },
    {
      label: "Durée",
      value: `${sequence.steps} étape${sequence.steps > 1 ? "s" : ""}${
        days > 0 ? ` sur ${days} jour${days > 1 ? "s" : ""}` : ""
      }`,
    },
    {
      label: "Envoi",
      value: s
        ? `${s.dailyLimit} par jour, ${s.sendDays.join(", ")}, de ${s.sendWindowStart} à ${s.sendWindowEnd}`
        : undefined,
    },
    { label: "Tags", value: sequence.tags?.length ? sequence.tags.join(", ") : undefined },
  ];

  return (
    <div className="flex flex-wrap items-start gap-x-12 gap-y-8">
      <section className="min-w-0 flex-[999_1_28rem]">
        {sequence.description && (
          <p className="mb-6 max-w-prose text-sm leading-relaxed text-muted-foreground">
            {sequence.description}
          </p>
        )}
        <dl className="divide-y divide-border border-y border-border">
          {rows.map((r) => (
            <div key={r.label} className="flex items-start justify-between gap-4 py-3 text-sm">
              <dt className="shrink-0 text-muted-foreground">{r.label}</dt>
              <dd
                className={cn(
                  "min-w-0 break-words text-right font-medium tabular-nums",
                  !r.value && "font-normal text-muted-foreground",
                )}
              >
                {r.value || "Non renseigné"}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="section-atelier min-w-0 flex-[1_1_16rem] space-y-4 p-4">
        <h2 className="section-atelier__title text-base">En bref</h2>
        <Stat label="Prospects inscrits" value={String(sequence.leads)} />
        <Stat label="Ouvertures" value={`${pct(sequence.opens)} %`} bar={pct(sequence.opens)} />
        <Stat label="Réponses" value={`${pct(sequence.replies)} %`} bar={pct(sequence.replies)} />
      </section>
    </div>
  );
}

function Stat({ label, value, bar }: { label: string; value: string; bar?: number }) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums">{value}</span>
      </div>
      {bar != null && (
        <div className="h-1 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary" style={{ width: `${bar}%` }} />
        </div>
      )}
    </div>
  );
}

function StepsTab({ steps }: { steps: NonNullable<Sequence["stepsDetail"]> }) {
  if (steps.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Le détail des étapes n'est pas enregistré pour cette séquence.
      </p>
    );
  }

  return (
    <ol className="relative max-w-3xl">
      <span aria-hidden className="absolute bottom-6 left-[1.125rem] top-6 w-px bg-border" />
      {steps.map((s, i) => {
        const Icon = CHANNEL[s.type].icon;
        return (
          <li key={s.id} className="relative flex gap-4 pb-4 last:pb-0">
            <span className="relative z-10 mt-3 grid size-9 shrink-0 place-items-center rounded-full border border-primary/40 bg-background text-primary">
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 rounded-xl border border-border bg-background p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  Étape {i + 1} · {CHANNEL[s.type].label}
                </p>
                <span className="rounded-md bg-surface px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                  {dayLabel(s.delay)}
                </span>
              </div>
              {s.subject && <p className="mt-2 text-sm font-medium">{s.subject}</p>}
              {s.content && (
                <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-muted-foreground">
                  {s.content}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ResultsTab({ sequence }: { sequence: Sequence }) {
  const opens = pct(sequence.opens);
  const replies = pct(sequence.replies);
  return (
    <section className="max-w-2xl space-y-6">
      <p className="text-sm text-muted-foreground">
        Sur {sequence.leads} prospect{sequence.leads > 1 ? "s" : ""} inscrit
        {sequence.leads > 1 ? "s" : ""}.
      </p>
      {[
        { label: "Ont ouvert", value: opens },
        { label: "Ont répondu", value: replies },
      ].map((r) => (
        <div key={r.label} className="space-y-2">
          <div className="flex items-baseline justify-between text-sm">
            <span>{r.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {Math.round((r.value / 100) * sequence.leads)} · {r.value} %
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary" style={{ width: `${r.value}%` }} />
          </div>
        </div>
      ))}
      {sequence.leads === 0 && (
        <p className="text-xs text-muted-foreground">
          Les résultats apparaîtront quand la séquence aura des prospects inscrits.
        </p>
      )}
    </section>
  );
}
