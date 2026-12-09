// src/server/sequences/unsubscribe.server.ts
// Page publique /desinscription : GET affiche une confirmation (les antivirus
// de messagerie ouvrent les liens), POST désinscrit. Le POST couvre aussi le
// désabonnement en un clic des messageries (RFC 8058, List-Unsubscribe-Post).

import { and, eq, inArray } from "drizzle-orm";

import { prospects, sequenceEnrollments, sequenceOptOuts } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { readLimitedBody } from "../http/web.server";
import { CLIENT_IP_HEADER } from "../security/client-ip.server";
import { getRateLimitStorage } from "../security/rate-limit.server";
import { emailHash, verifyUnsubscribeToken } from "./sending-rules";
import { unsubscribeSecret } from "./sequence-engine.server";

const RULE = { window: 60, max: 20 } as const;

function page(title: string, text: string, status = 200, token?: string): Response {
  const form = token
    ? `<form method="post"><input type="hidden" name="t" value="${token}"><button type="submit">Confirmer la désinscription</button></form>`
    : "";
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#1a1a1a}button{font:inherit;padding:.6rem 1.2rem;border-radius:.5rem;border:1px solid #1a1a1a;background:#1a1a1a;color:#fff;cursor:pointer}</style></head><body><h1>${title}</h1><p>${text}</p>${form}</body></html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

/** Désinscrit le prospect de toutes les séquences de cet utilisateur et note l'opposition. */
export async function unsubscribeProspect(userId: string, prospectId: string): Promise<void> {
  await withUser(userId, async (tx) => {
    const [person] = await tx
      .select({ email: prospects.email })
      .from(prospects)
      .where(and(eq(prospects.userId, userId), eq(prospects.id, prospectId)));
    const email = person?.email?.trim();
    if (email) {
      await tx
        .insert(sequenceOptOuts)
        .values({ userId, emailHash: emailHash(email) })
        .onConflictDoNothing();
    }
    await tx
      .update(sequenceEnrollments)
      .set({ status: "unsubscribed", nextRunAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(sequenceEnrollments.userId, userId),
          eq(sequenceEnrollments.prospectId, prospectId),
          inArray(sequenceEnrollments.status, ["active", "paused", "error", "finished"]),
        ),
      );
  });
}

export async function handleUnsubscribeRequest(request: Request): Promise<Response> {
  const ip = request.headers.get(CLIENT_IP_HEADER) ?? "inconnue";
  const limit = await getRateLimitStorage().consume(`unsubscribe:${ip}`, RULE);
  if (!limit.allowed) return page("Trop de demandes", "Réessayez dans une minute.", 429);

  let token = new URL(request.url).searchParams.get("t");
  if (request.method === "POST" && !token) {
    const body = await readLimitedBody(request, 2048);
    token = body ? new URLSearchParams(body).get("t") : null;
  }
  const target = verifyUnsubscribeToken(unsubscribeSecret(), token);
  if (!target) {
    return page("Lien invalide", "Ce lien de désinscription n'est pas valide.", 400);
  }
  if (request.method !== "POST") {
    return page(
      "Ne plus recevoir ces messages",
      "Confirmez pour ne plus recevoir de messages de cet expéditeur.",
      200,
      token!,
    );
  }
  try {
    await unsubscribeProspect(target.userId, target.prospectId);
  } catch (error) {
    console.error("Désinscription : échec", error instanceof Error ? error.name : typeof error);
    return page("Erreur", "La désinscription n'a pas pu être enregistrée. Réessayez.", 500);
  }
  return page("C'est noté", "Vous ne recevrez plus de messages de cet expéditeur.");
}
