// frontend/routes/app/carte.tsx

import { createFileRoute } from "@tanstack/react-router";
import { LeadMapPage } from "@/components/map/lead-map-page";

export const Route = createFileRoute("/app/carte")({
  head: () => ({ meta: [{ title: "Carte Lead · LeadCortex" }] }),
  component: LeadMapPage,
});
