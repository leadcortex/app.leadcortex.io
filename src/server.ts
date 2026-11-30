// src/server.ts

import "dotenv/config";
import "../frontend/lib/core/error-capture";

import { consumeLastCapturedError } from "../frontend/lib/core/error-capture";
import { renderErrorPage } from "../frontend/lib/core/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Plafond de taille pour les appels de fonctions serveur (protège la mémoire et
// le coût des appels IA). Les schémas zod appliquent ensuite des limites par champ.
const SERVER_FN_PATH_PREFIX = "/_serverFn";
const SERVER_FN_MAX_BODY_BYTES = 64 * 1024;

function isOversizedServerFnRequest(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return false;
  }
  if (!pathname.startsWith(SERVER_FN_PATH_PREFIX)) return false;
  const declaredLength = Number(request.headers.get("content-length"));
  return Number.isFinite(declaredLength) && declaredLength > SERVER_FN_MAX_BODY_BYTES;
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (isOversizedServerFnRequest(request)) {
      return new Response("Requête trop volumineuse.", {
        status: 413,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
