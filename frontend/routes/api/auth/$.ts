// frontend/routes/api/auth/$.ts

import { createFileRoute } from "@tanstack/react-router";
import { getRequestIP } from "@tanstack/react-start/server";

import { handleBetterAuthRequest } from "@server/auth/better-auth.server";

const handle = ({ request }: { request: Request }) =>
  handleBetterAuthRequest(request, getRequestIP());

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: handle,
      POST: handle,
    },
  },
});
