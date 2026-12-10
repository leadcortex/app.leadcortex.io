// frontend/routes/desinscription.ts
// Page publique de désinscription des séquences (lien signé dans chaque e-mail).

import { createFileRoute } from "@tanstack/react-router";
import { handleUnsubscribeRequest } from "@server/sequences/unsubscribe.server";

const handle = async ({ request }: { request: Request }) => handleUnsubscribeRequest(request);

export const Route = createFileRoute("/desinscription")({
  server: { handlers: { GET: handle, POST: handle } },
});
