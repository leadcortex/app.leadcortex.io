// frontend/routes/api/dev-login.ts

import { createFileRoute } from "@tanstack/react-router";
import { handleDevLogin } from "@server/auth/dev-login.server";

export const Route = createFileRoute("/api/dev-login")({
  server: {
    handlers: {
      GET: async ({ request }) => handleDevLogin(request),
    },
  },
});
