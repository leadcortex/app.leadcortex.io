// frontend/routes/app/forms/new.tsx

import { createFileRoute } from "@tanstack/react-router";
import { CreateFormSkeleton } from "@/components/skeletons";
import { FormBuilder } from "@/components/forms/form-builder";

export const Route = createFileRoute("/app/forms/new")({
  head: () => ({ meta: [{ title: "Nouveau formulaire · LeadCortex" }] }),
  pendingComponent: () => <CreateFormSkeleton />,
  component: () => <FormBuilder />,
});
