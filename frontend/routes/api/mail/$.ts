// frontend/routes/api/mail/$.ts
// Toutes les routes de la boîte mail (libellés, fils, actions, envoi, pièces jointes).

import { createFileRoute } from "@tanstack/react-router";
import { handleGmailRequest } from "@server/mail/gmail.server";

const handle = async ({ request }: { request: Request }) =>
  (await handleGmailRequest(request)) ?? new Response("Route introuvable.", { status: 404 });

export const Route = createFileRoute("/api/mail/$")({
  server: { handlers: { GET: handle, POST: handle, DELETE: handle } },
});
