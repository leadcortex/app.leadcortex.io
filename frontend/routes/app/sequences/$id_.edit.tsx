// frontend/routes/app/sequences/$id_.edit.tsx
// Modification d'une séquence existante : même formulaire que la création.

import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { CreateFormSkeleton } from "@/components/skeletons";
import { SequenceForm } from "@/components/sequences/sequence-form";
import { useAppStore } from "@/lib/state/store";

export const Route = createFileRoute("/app/sequences/$id_/edit")({
  head: () => ({ meta: [{ title: "Modifier la séquence · LeadCortex" }] }),
  pendingComponent: () => <CreateFormSkeleton />,
  component: EditSequencePage,
});

function EditSequencePage() {
  const { id } = Route.useParams();
  const sequence = useAppStore().sequences.find((s) => s.id === id);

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

  // La clé recrée le formulaire si on passe d'une séquence à une autre.
  return <SequenceForm key={sequence.id} existing={sequence} />;
}
