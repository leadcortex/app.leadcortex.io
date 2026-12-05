// frontend/routes/api/billing/webhook.ts

import { createFileRoute } from "@tanstack/react-router";
import { handleStripeWebhook } from "@server/billing/stripe.server";

export const Route = createFileRoute("/api/billing/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => handleStripeWebhook(request),
    },
  },
});
