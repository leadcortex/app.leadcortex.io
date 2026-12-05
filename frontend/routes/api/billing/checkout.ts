// frontend/routes/api/billing/checkout.ts

import { createFileRoute } from "@tanstack/react-router";
import { handleCheckout } from "@server/billing/stripe.server";

export const Route = createFileRoute("/api/billing/checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => handleCheckout(request),
    },
  },
});
