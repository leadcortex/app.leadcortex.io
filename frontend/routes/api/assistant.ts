// frontend/routes/api/assistant.ts

import { createFileRoute } from "@tanstack/react-router";
import { handleAssistantRequest } from "@server/assistant/assistant.server";

export const Route = createFileRoute("/api/assistant")({
  server: {
    handlers: {
      POST: async ({ request }) => handleAssistantRequest(request),
    },
  },
});
