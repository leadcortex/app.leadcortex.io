// src/server/security/origin-guard.server.ts

import { isSameOriginRequest } from "../http/web.server";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function originGuard<T>(options: {
  request: Request;
  handlerType: string;
  next: () => T;
}): T | Response {
  const { request, handlerType, next } = options;
  if (handlerType !== "serverFn" || READ_METHODS.has(request.method.toUpperCase())) return next();
  if (isSameOriginRequest(request)) return next();
  return Response.json(
    { error: "Origine de requête invalide." },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}
