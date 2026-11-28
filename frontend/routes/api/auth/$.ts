// frontend/routes/api/auth/$.ts

import { createFileRoute } from "@tanstack/react-router";
import { getRequestIP } from "@tanstack/react-start/server";

import { getBetterAuth } from "@server/auth/better-auth.server";
import { withClientIp } from "@server/security/client-ip.server";

const handle = ({ request }: { request: Request }) =>
  getBetterAuth().handler(withClientIp(request, getRequestIP()));

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: handle,
      POST: handle,
    },
  },
});
