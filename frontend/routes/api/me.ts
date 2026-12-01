// frontend/routes/api/me.ts

import { createFileRoute } from "@tanstack/react-router";
import { handleProfileRequest } from "@server/auth/profile.server";

export const Route = createFileRoute("/api/me")({
  server: {
    handlers: {
      GET: async ({ request }) => handleProfileRequest(request),
      PATCH: async ({ request }) => handleProfileRequest(request),
    },
  },
});
