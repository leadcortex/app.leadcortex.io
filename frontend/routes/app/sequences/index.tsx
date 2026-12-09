// frontend/routes/app/sequences/index.tsx

import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { deleteSequence, updateSequence } from "@server/sequences/sequences.functions";
import type { SequenceRecord } from "@server/sequences/sequences.schema";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { Eye, Edit, Pause, Play, Plus, Trash2 } from "@/components/icons";
import { SequencesListSkeleton } from "@/components/skeletons";
import { ActionMenu } from "@/components/common/action-menu";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { STATUS_LABEL, STEP_LABEL } from "@/components/sequences/sequence-labels";
import { errorText, useRefreshSequences, useSequences } from "@/hooks/use-sequences";

export const Route = createFileRoute("/app/sequences/")({
  head: () => ({
    meta: [
      { title: "Séquences · Sonavit" },
      {
        name: "description",
        content: "Vos séquences de prospection : étapes et prospects inscrits.",
      },
      { property: "og:title", content: "Séquences · Sonavit" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  pendingComponent: () => <SequencesListSkeleton />,
  component: SequencesPage,
});

function SequencesPage() {
  const navigate = useNavigate();
  const query = useSequences();
  const refresh = useRefreshSequences();
  const [toDelete, setToDelete] = useState<SequenceRecord | null>(null);

  const toggle = async (row: SequenceRecord) => {
    const next = row.status === "active" ? "paused" : "active";
    try {
      await updateSequence({ data: { id: row.id, patch: { status: next } } });
      await refresh();
      toast.success(next === "active" ? "Séquence activée" : "Séquence en pause");
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const remove = async (row: SequenceRecord) => {
    try {
      await deleteSequence({ data: { id: row.id } });
      await refresh();
      toast.success(`« ${row.name} » supprimée`);
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const newButton = (
    <Button asChild>
      <Link to="/app/sequences/new">
        <Plus /> Nouvelle séquence
      </Link>
    </Button>
  );

  if (query.isPending) return <SequencesListSkeleton />;

  const rows = query.data ?? [];
  const enrolled = (s: SequenceRecord) => Object.values(s.stats).reduce((n, v) => n + v, 0);

  return (
    <div className="mx-auto w-full max-w-4xl pb-16">
      <PageHeader eyebrow="Engager" title="Vos séquences." actions={newButton} />

      {query.error ? (
        <div className="space-y-3 py-12 text-center">
          <p className="text-sm text-destructive">{errorText(query.error)}</p>
          <Button variant="outline" onClick={() => query.refetch()}>
            Réessayer
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Aucune séquence"
          description="Créez-en une à la main ou faites générer un brouillon."
          action={{
            label: "Créer une séquence",
            onClick: () => navigate({ to: "/app/sequences/new" }),
          }}
        />
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {rows.map((row) => {
            const channels = [...new Set(row.steps.map((s) => STEP_LABEL[s.type]))].join(", ");
            return (
              <li key={row.id} className="flex min-h-16 items-center gap-3 px-4 py-3">
                <Link
                  to="/app/sequences/$id"
                  params={{ id: row.id }}
                  className="min-w-0 flex-1 hover:text-primary"
                >
                  <p className="truncate text-sm font-medium">{row.name}</p>
                  <p className="truncate text-xs text-muted-foreground tabular-nums">
                    {row.steps.length} étape{row.steps.length > 1 ? "s" : ""} · {channels} ·{" "}
                    {enrolled(row)} inscrit{enrolled(row) > 1 ? "s" : ""}
                  </p>
                </Link>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {STATUS_LABEL[row.status]}
                </span>
                <ActionMenu
                  items={[
                    {
                      label: "Ouvrir",
                      icon: Eye,
                      onSelect: () =>
                        navigate({ to: "/app/sequences/$id", params: { id: row.id } }),
                    },
                    {
                      label: "Modifier",
                      icon: Edit,
                      onSelect: () =>
                        navigate({ to: "/app/sequences/$id/edit", params: { id: row.id } }),
                    },
                    ...(row.status === "archived"
                      ? []
                      : [
                          {
                            label: row.status === "active" ? "Mettre en pause" : "Activer",
                            icon: row.status === "active" ? Pause : Play,
                            onSelect: () => void toggle(row),
                          },
                        ]),
                    {
                      label: "Supprimer",
                      icon: Trash2,
                      tone: "danger" as const,
                      separatorBefore: true,
                      onSelect: () => setToDelete(row),
                    },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        onConfirm={() => toDelete && void remove(toDelete)}
        title="Supprimer cette séquence ?"
        description="Les étapes et les inscriptions seront supprimées. Cette action est définitive."
        confirmLabel="Supprimer"
        variant="destructive"
      />
    </div>
  );
}
