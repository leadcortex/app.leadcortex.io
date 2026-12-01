// scripts/serve.mjs

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serve } from "srvx/node";
import { serveStatic } from "srvx/static";

const root = resolve(import.meta.dirname, "..");
const entry = await import(pathToFileURL(resolve(root, "dist/server/server.js")).href);
const app = entry.default;
const { secureResponse } = entry;
const assets = serveStatic({ dir: resolve(root, "dist/client") });

function pathnameOf(request) {
  try {
    return new URL(request.url).pathname;
  } catch {
    return undefined;
  }
}

serve({
  port: Number(process.env.PORT ?? 3000),
  hostname: process.env.HOST ?? "0.0.0.0",
  maxRequestBodySize: 25 * 1024 * 1024,
  middleware: [
    async (request, next) => {
      const response = await assets(request, () => undefined);
      return response ? secureResponse(response, pathnameOf(request)) : next();
    },
  ],
  fetch: (request) => app.fetch(request),
});
