// scripts/start.mjs
//
// Serveur de production : sert les fichiers statiques de dist/client et
// transmet le reste au gestionnaire SSR (dist/server/server.js).
// Lancement : `npm run build` puis `npm start`. Le port vient de PORT (hébergeur), 3000 par défaut.

import { fileURLToPath } from "node:url";
import { serve } from "srvx/node";
import { serveStatic } from "srvx/static";
import app from "../dist/server/server.js";

const clientDir = fileURLToPath(new URL("../dist/client", import.meta.url));
const port = Number(process.env.PORT) || 3000;

serve({
  port,
  hostname: "0.0.0.0",
  middleware: [serveStatic({ dir: clientDir })],
  fetch: (request) => app.fetch(request, undefined, undefined),
});
