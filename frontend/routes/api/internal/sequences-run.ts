// frontend/routes/api/internal/sequences-run.ts
// Déclencheur du moteur d'envoi des séquences (protégé par CRON_SECRET).

import { createFileRoute } from "@tanstack/react-router";
import { handleSequenceCron } from "@server/sequences/cron.server";

export const Route = createFileRoute("/api/internal/sequences-run")({
  server: { handlers: { POST: async ({ request }) => handleSequenceCron(request) } },
});
