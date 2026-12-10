// src/server/sequences/cron.server.ts
// POST /api/internal/sequences/run, appelée toutes les 5 min par un service de
// cron (Authorization: Bearer CRON_SECRET). Répond tout de suite (202) : le
// passage continue dans le processus, les services de cron gratuits coupent à 30 s.

import { createHash, timingSafeEqual } from "node:crypto";

import { runDueSequenceSteps } from "./sequence-engine.server";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Comparaison en temps constant ; secret absent ou trop court : route fermée. */
export function isCronAuthorized(header: string | null, secret = process.env.CRON_SECRET ?? "") {
  if (secret.length < 32 || !header?.startsWith("Bearer ")) return false;
  return timingSafeEqual(digest(header.slice(7)), digest(secret));
}

export function handleSequenceCron(request: Request): Response {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return new Response(null, { status: 404 });
  }
  void runDueSequenceSteps().then(
    (summary) => {
      if (summary && (summary.sent || summary.errors)) {
        console.info("Séquences : passage", JSON.stringify(summary));
      }
    },
    (error) =>
      console.error(
        "Séquences : passage échoué",
        error instanceof Error ? error.name : typeof error,
      ),
  );
  return Response.json({ ok: true }, { status: 202, headers: { "cache-control": "no-store" } });
}
