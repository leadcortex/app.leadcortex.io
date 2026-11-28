// src/start.ts

import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "../frontend/lib/core/error-page";
import { secureResponse } from "./server/security/headers.server";
import { logServerError } from "./server/security/log-error.server";
import { originGuard } from "./server/security/origin-guard.server";
import { isUnknownServerFn, unknownServerFnResponse } from "./server/security/server-fn.server";

const securityHeadersMiddleware = createMiddleware().server(async ({ next, pathname }) => {
  const result = await next();
  return { ...result, response: secureResponse(result.response, pathname) };
});

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    if (isUnknownServerFn(error)) return unknownServerFnResponse();
    logServerError("serveur", error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

const originMiddleware = createMiddleware().server(({ request, handlerType, next }) =>
  originGuard({ request, handlerType, next }),
);
Object.defineProperty(originMiddleware, Symbol.for("tanstack-start:csrf-middleware"), {
  value: true,
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware, errorMiddleware, originMiddleware],
}));
