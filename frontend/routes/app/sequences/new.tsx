// frontend/routes/app/sequences/new.tsx

import { createFileRoute } from "@tanstack/react-router";
import { CreateFormSkeleton } from "@/components/skeletons";
import { SequenceForm } from "@/components/sequences/sequence-form";

export const Route = createFileRoute("/app/sequences/new")({
  head: () => ({
    meta: [
      { title: "Nouvelle séquence · LeadCortex" },
      {
        name: "description",
        content:
          "Créez une séquence de prospection : emails, messages LinkedIn et appels, avec horaires d'envoi et brouillon proposé par l'IA.",
      },
      { property: "og:title", content: "Nouvelle séquence · LeadCortex" },
      {
        property: "og:description",
        content: "Créez une séquence de prospection par email, LinkedIn et téléphone.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  pendingComponent: () => <CreateFormSkeleton />,
  component: () => <SequenceForm />,
});
