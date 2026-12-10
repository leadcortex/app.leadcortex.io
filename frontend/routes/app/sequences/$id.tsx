// frontend/routes/app/sequences/$id.tsx
// Fiche d'une séquence : étapes, aperçu rendu, prospects inscrits.

import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  deleteSequence,
  unenrollProspects,
  updateSequence,
} from "@server/sequences/sequences.functions";
import type {
  EnrollmentRecord,
  SequenceRecord,
  SequenceStatus,
  SequenceStepRecord,
} from "@server/sequences/sequences.schema";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Edit, Loader2, Pause, Play, Plus, Trash2, X } from "@/components/icons";
import { DetailViewSkeleton } from "@/components/skeletons";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EnrollDialog } from "@/components/sequences/enroll-dialog";
import { SequenceSendNotice } from "@/components/sequences/send-notice";
import { ENROLLMENT_LABEL, STATUS_LABEL, STEP_LABEL } from "@/components/sequences/sequence-labels";
import {
  errorText,
  useEnrollments,
  useRefreshSequences,
  useSequence,
  useStepPreview,
} from "@/hooks/use-sequences";

export const Route = createFileRoute("/app/sequences/$id")({
  head: () => ({ meta: [{ title: "Séquence · Sonavit" }] }),
  pendingComponent: () => <DetailViewSkeleton />,
  component: SequenceDetailPage,
});

function SequenceDetailPage() {
  const { id } = Route.useParams();
  const query = useSequence(id);
  const enrollments = useEnrollments(id);

  if (query.isPending) return <DetailViewSkeleton />;
  if (!query.data) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-lg font-semibold">Séquence introuvable</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {query.error ? errorText(query.error) : "Elle a peut-être été supprimée."}
        </p>
        <Button variant="outline" className="mt-6" asChild>
          <Link to="/app/sequences">
            <ArrowLeft /> Retour aux séquences
          </Link>
        </Button>
      </div>
    );
  }
  return (
    <Detail sequence={query.data} enrollments={enrollments.data} enrollError={enrollments.error} />
  );
}

function Detail({
  sequence,
  enrollments,
  enrollError,
}: {
  sequence: SequenceRecord;
  enrollments: EnrollmentRecord[] | undefined;
  enrollError: unknown;
}) {
  const navigate = useNavigate();
  const refresh = useRefreshSequences();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const setStatus = async (status: SequenceStatus) => {
    setBusy(true);
    try {
      await updateSequence({ data: { id: sequence.id, patch: { status } } });
      await refresh();
      toast.success(`Séquence : ${STATUS_LABEL[status].toLowerCase()}`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await deleteSequence({ data: { id: sequence.id } });
      await refresh();
      toast.success(`« ${sequence.name} » supprimée`);
      navigate({ to: "/app/sequences" });
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const unenroll = async (prospectId: string) => {
    try {
      await unenrollProspects({ data: { sequenceId: sequence.id, prospectIds: [prospectId] } });
      await refresh();
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const active = sequence.status === "active";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-12 pb-16">
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/app/sequences">
            <ArrowLeft /> Séquences
          </Link>
        </Button>
        <PageHeader
          eyebrow={STATUS_LABEL[sequence.status]}
          title={sequence.name}
          description={sequence.goal || undefined}
          actions={
            <>
              <Button
                variant="outline"
                disabled={busy || sequence.status === "archived"}
                onClick={() => (active ? setStatus("paused") : setConfirmActivate(true))}
              >
                {busy ? <Loader2 className="animate-spin" /> : active ? <Pause /> : <Play />}
                {active ? "Mettre en pause" : "Activer"}
              </Button>
              <Button variant="outline" asChild>
                <Link to="/app/sequences/$id/edit" params={{ id: sequence.id }}>
                  <Edit /> Modifier
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Supprimer"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 />
              </Button>
            </>
          }
        />
      </div>

      <SequenceSendNotice sequenceId={sequence.id} active={active} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Étapes</h2>
        <ol className="space-y-3">
          {sequence.steps.map((step, i) => (
            <StepCard
              key={step.id}
              index={i + 1}
              step={step}
              sequenceId={sequence.id}
              enrolled={(enrollments ?? []).filter((e) => e.status !== "unsubscribed")}
            />
          ))}
        </ol>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            Prospects inscrits
            {enrollments && (
              <span className="ml-2 text-sm font-normal tabular-nums text-muted-foreground">
                {enrollments.length}
              </span>
            )}
          </h2>
          <Button onClick={() => setEnrollOpen(true)}>
            <Plus /> Inscrire des prospects
          </Button>
        </div>
        {enrollError ? (
          <p className="text-sm text-destructive">{errorText(enrollError)}</p>
        ) : !enrollments ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : enrollments.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Aucun prospect inscrit pour l'instant.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {enrollments.map((e) => (
              <li key={e.id} className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {e.prospectName}
                  <span className="text-muted-foreground"> · {e.company}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {ENROLLMENT_LABEL[e.status]}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Retirer ${e.prospectName}`}
                  onClick={() => unenroll(e.prospectId)}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <EnrollDialog open={enrollOpen} onOpenChange={setEnrollOpen} sequenceId={sequence.id} />
      <ConfirmDialog
        open={confirmActivate}
        onOpenChange={setConfirmActivate}
        onConfirm={() => setStatus("active")}
        title="Activer la séquence ?"
        description="Les e-mails partiront depuis votre Gmail aux prospects inscrits, du lundi au vendredi de 8 h à 18 h, avec un plafond par jour. Chaque e-mail contient un lien de désinscription, et l'envoi s'arrête pour un prospect dès qu'il répond."
        confirmLabel="Activer et envoyer"
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        onConfirm={remove}
        title="Supprimer cette séquence ?"
        description="Les étapes et les inscriptions seront supprimées. Cette action est définitive."
        confirmLabel="Supprimer"
        variant="destructive"
      />
    </div>
  );
}

function StepCard({
  index,
  step,
  sequenceId,
  enrolled,
}: {
  index: number;
  step: SequenceStepRecord;
  sequenceId: string;
  enrolled: EnrollmentRecord[];
}) {
  const [open, setOpen] = useState(false);
  const [prospectId, setProspectId] = useState("");
  const preview = useStepPreview(sequenceId, step.id, open && prospectId ? prospectId : null);

  return (
    <li className="space-y-3 rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium tabular-nums">{index}</span>
        <span>{STEP_LABEL[step.type]}</span>
        <span className="text-muted-foreground tabular-nums">
          {step.delayDays === 0 ? "Jour de l'inscription" : `Jour ${step.delayDays}`}
        </span>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setOpen((o) => !o)}>
          {open ? "Masquer l'aperçu" : "Aperçu"}
        </Button>
      </div>
      {step.subject && <p className="text-sm font-medium">{step.subject}</p>}
      <p className="whitespace-pre-wrap text-sm text-muted-foreground">{step.body}</p>

      {open && (
        <div className="space-y-3 border-t border-border pt-3">
          {enrolled.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Inscrivez d'abord un prospect pour voir le texte rendu.
            </p>
          ) : (
            <>
              <select
                aria-label="Prospect pour l'aperçu"
                value={prospectId}
                onChange={(e) => setProspectId(e.target.value)}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm sm:w-auto"
              >
                <option value="">Choisir un prospect inscrit</option>
                {enrolled.map((e) => (
                  <option key={e.id} value={e.prospectId}>
                    {e.prospectName} · {e.company}
                  </option>
                ))}
              </select>
              {preview.isFetching && <p className="text-sm text-muted-foreground">Chargement…</p>}
              {preview.error && (
                <p className="text-sm text-destructive">{errorText(preview.error)}</p>
              )}
              {preview.data && !preview.isFetching && (
                <div className="rounded-xl bg-surface/60 p-4 text-sm">
                  {preview.data.subject && <p className="font-medium">{preview.data.subject}</p>}
                  <p className="mt-2 whitespace-pre-wrap">{preview.data.body}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}
