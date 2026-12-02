// frontend/routes/app/forms/$id.tsx
// Ouvrir un formulaire, c'est le modifier : même éditeur que la création.

import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { CreateFormSkeleton } from "@/components/skeletons";
import { FormBuilder } from "@/components/forms/form-builder";
import { useAppStore } from "@/lib/state/store";

export const Route = createFileRoute("/app/forms/$id")({
  head: () => ({ meta: [{ title: "Formulaire · LeadCortex" }] }),
  pendingComponent: () => <CreateFormSkeleton />,
  component: EditFormPage,
});

function EditFormPage() {
  const { id } = Route.useParams();
  const form = useAppStore().forms.find((f) => f.id === id);

  if (!form) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-lg font-semibold">Formulaire introuvable</h1>
        <p className="mt-2 text-sm text-muted-foreground">Il a peut-être été supprimé.</p>
        <Button variant="outline" className="mt-6" asChild>
          <Link to="/app/forms">
            <ArrowLeft /> Retour aux formulaires
          </Link>
        </Button>
      </div>
    );
  }

  return <FormBuilder key={form.id} existing={form} />;
}
