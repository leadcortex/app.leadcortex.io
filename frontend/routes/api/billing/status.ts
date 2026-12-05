// frontend/routes/api/billing/status.ts

import { createFileRoute } from "@tanstack/react-router";
import { handleBillingStatus } from "@server/billing/stripe.server";

export const Route = createFileRoute("/api/billing/status")({
  server: {
    handlers: {
      GET: async ({ request }) => handleBillingStatus(request),
    },
  },
});
