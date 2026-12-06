// frontend/routes/api/billing/portal.ts

import { createFileRoute } from "@tanstack/react-router";
import { handlePortal } from "@server/billing/stripe.server";

export const Route = createFileRoute("/api/billing/portal")({
  server: {
    handlers: {
      POST: async ({ request }) => handlePortal(request),
    },
  },
});
