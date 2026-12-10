// src/server/billing/stripe.server.ts
//
// Abonnements Stripe : page de paiement hébergée par Stripe, puis webhook signé
// qui tient la table subscriptions à jour (seule source de l'accès payant, voir
// access.server.ts). Portail client Stripe pour gérer ou résilier ; la
// suppression de compte résilie d'abord chez Stripe.
// L'API est appelée par fetch : un appel et une signature, sans dépendance.
// Clés réelles (sk_live_) acceptées seulement en production.

import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, lte, notInArray } from "drizzle-orm";
import { z } from "zod";

import { getPlan } from "../../../frontend/lib/data/pricing-strategy";
import { getCurrentUser } from "../auth/session.server";
import { subscriptions, users } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { BETA_CLOSED_MESSAGE, betaInfo, isBetaActive } from "./beta.server";
import { complimentaryUntil } from "./complimentary.server";
import { appUrl, isSameOriginRequest, readLimitedBody } from "../http/web.server";
import { logServerError } from "../security/log-error.server";
import { getRateLimitStorage } from "../security/rate-limit.server";

const TRIAL_DAYS = 7;
const SIGNATURE_TOLERANCE_S = 300;
/** Tant qu'un abonnement a un de ces états, on n'en ouvre pas un second. */
const ONGOING = ["trialing", "active", "past_due"];
/** États définitifs chez Stripe : un événement en retard ne les rouvre pas. */
const FINAL = ["canceled", "incomplete_expired"];

const planId = z.enum(["starter", "founder", "studio"]);
const cycle = z.enum(["monthly", "annual"]);
const checkoutBody = z.object({ planId, cycle });

export function stripeKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  if (/^(sk|rk)_test_/.test(key)) return key;
  return /^(sk|rk)_live_/.test(key) && env.NODE_ENV === "production" ? key : null;
}

const isLiveKey = (key: string) => /^(sk|rk)_live_/.test(key);

async function stripeApi(
  key: string,
  method: "POST" | "DELETE",
  path: string,
  body?: URLSearchParams,
): Promise<{ url?: string }> {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}` },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as {
    url?: string;
    error?: { code?: string };
  };
  if (!response.ok) {
    // Code Stripe seulement : le message peut contenir l'e-mail du client.
    throw Object.assign(new Error(`Stripe ${response.status}`), {
      code: data.error?.code ?? response.status,
    });
  }
  return data;
}

export function checkoutParams(
  id: z.infer<typeof planId>,
  billing: z.infer<typeof cycle>,
  user: { id: string; email: string },
  origin: string,
  trial: boolean,
): URLSearchParams {
  const plan = getPlan(id);
  const annual = billing === "annual";
  const price = annual ? plan.annualPrice : plan.monthlyPrice;
  const item = "line_items[0][price_data]";
  const meta = "subscription_data[metadata]";
  return new URLSearchParams({
    mode: "subscription",
    locale: "fr",
    customer_email: user.email,
    client_reference_id: user.id,
    "line_items[0][quantity]": "1",
    [`${item}[currency]`]: "eur",
    [`${item}[unit_amount]`]: String(Math.round(price * 100)),
    [`${item}[recurring][interval]`]: annual ? "year" : "month",
    [`${item}[product_data][name]`]: `Sonavit ${plan.name}`,
    [`${meta}[user_id]`]: user.id,
    [`${meta}[plan_id]`]: id,
    [`${meta}[cycle]`]: billing,
    ...(trial ? { "subscription_data[trial_period_days]": String(TRIAL_DAYS) } : {}),
    success_url: `${origin}/app/settings/billing`,
    cancel_url: `${origin}/app/settings/billing`,
  });
}

/** Signature « Stripe-Signature » : HMAC-SHA256 de « horodatage.corps ». */
export function verifySignature(
  body: string,
  header: string | null,
  secret: string,
  now = Math.floor(Date.now() / 1000),
): boolean {
  const parts = (header ?? "").split(",").map((part) => part.split("="));
  const time = parts.find(([k]) => k === "t")?.[1];
  if (!time || Math.abs(now - Number(time)) > SIGNATURE_TOLERANCE_S) return false;
  const expected = createHmac("sha256", secret).update(`${time}.${body}`).digest();
  return parts.some(([k, v]) => {
    if (k !== "v1" || !v) return false;
    const given = Buffer.from(v, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

const seconds = z.number().int().nullish();

const subscriptionEvent = z.object({
  type: z.enum([
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
  ]),
  livemode: z.boolean(),
  created: z.number().int(),
  data: z.object({
    object: z.object({
      id: z.string().max(255),
      customer: z.string().max(255),
      status: z.string().max(32),
      trial_end: seconds,
      // Selon la version de l'API Stripe, la fin de période est sur l'abonnement ou la ligne.
      current_period_end: seconds,
      items: z.object({ data: z.array(z.object({ current_period_end: seconds })) }).optional(),
      metadata: z.object({ user_id: z.uuid(), plan_id: planId, cycle }),
    }),
  }),
});

const date = (value: number | null | undefined) => (value ? new Date(value * 1000) : null);

/** `live` : mode de la clé serveur ; un événement de l'autre mode est ignoré. */
export function subscriptionFromEvent(event: unknown, live = false) {
  const parsed = subscriptionEvent.safeParse(event);
  if (!parsed.success || parsed.data.livemode !== live) return null;
  const sub = parsed.data.data.object;
  return {
    id: sub.id,
    userId: sub.metadata.user_id,
    planId: sub.metadata.plan_id,
    cycle: sub.metadata.cycle,
    status: sub.status,
    customerId: sub.customer,
    trialEnd: date(sub.trial_end),
    periodEnd: date(sub.current_period_end ?? sub.items?.data[0]?.current_period_end),
    eventAt: new Date(parsed.data.created * 1000),
  };
}

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const refuse = (status: number, error: string) => json(status, { error });

const userSubscriptions = (userId: string) =>
  withUser(userId, (tx) =>
    tx
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .orderBy(desc(subscriptions.eventAt)),
  );

export async function handleBillingStatus(request: Request): Promise<Response> {
  const user = await getCurrentUser(request);
  if (!user) return refuse(401, "Authentification requise.");
  // Accès offert en cours : affiché, et le parcours de paiement n'est pas proposé.
  const complimentary = await complimentaryUntil(user.id).catch((error: unknown) => {
    logServerError("acces-offert", error);
    return null;
  });
  const founderSince = await withUser(user.id, (tx) =>
    tx.select({ since: users.founderSince }).from(users).where(eq(users.id, user.id)),
  ).then(
    ([row]) => row?.since ?? null,
    (error: unknown) => {
      logServerError("membre-fondateur", error);
      return null;
    },
  );
  const reply = (body: object) =>
    json(200, { ...body, complimentaryUntil: complimentary, beta: betaInfo(), founderSince });
  if (!stripeKey()) return reply({ enabled: false, subscription: null });
  try {
    const rows = await userSubscriptions(user.id);
    const row = rows.find((r) => ONGOING.includes(r.status)) ?? rows[0];
    const subscription = row
      ? {
          planId: row.planId,
          cycle: row.cycle,
          status: row.status,
          trialEnd: row.trialEnd,
          periodEnd: row.periodEnd,
        }
      : null;
    return reply({ enabled: true, subscription });
  } catch (error) {
    logServerError("abonnement", error);
    return reply({ enabled: true, subscription: null });
  }
}

export async function handleCheckout(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) return refuse(403, "Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) return refuse(401, "Authentification requise.");
  // Bêta gratuite : aucune session Stripe n'est créée.
  if (isBetaActive()) return refuse(403, BETA_CLOSED_MESSAGE);
  const key = stripeKey();
  if (!key) return refuse(503, "Le paiement n'est pas configuré.");

  const raw = await readLimitedBody(request, 1_000);
  let input;
  try {
    input = checkoutBody.parse(JSON.parse(raw ?? ""));
  } catch {
    return refuse(400, "Forfait invalide.");
  }
  const limit = await getRateLimitStorage().consume(`billing:${user.id}`, { window: 60, max: 10 });
  if (!limit.allowed) return refuse(429, "Trop d'essais. Réessaie dans une minute.");

  try {
    const rows = await userSubscriptions(user.id);
    if (rows.some((r) => ONGOING.includes(r.status))) {
      return refuse(409, "Tu as déjà un abonnement en cours.");
    }
    if (await complimentaryUntil(user.id)) return refuse(409, "Tu as un accès offert en cours.");
    const params = checkoutParams(input.planId, input.cycle, user, appUrl().origin, !rows.length);
    // Même client Stripe pour un même compte : le lien vient de notre base, pas du navigateur.
    const customer = rows.find((r) => r.customerId)?.customerId;
    if (customer) {
      params.delete("customer_email");
      params.set("customer", customer);
    }
    const session = await stripeApi(key, "POST", "checkout/sessions", params);
    if (!session.url) throw new Error("Stripe sans url");
    return json(200, { url: session.url });
  } catch (error) {
    logServerError("paiement", error);
    return refuse(502, "La page de paiement ne s'ouvre pas. Réessaie dans un instant.");
  }
}

/** Clé étrangère absente (code Postgres 23503), éventuellement enveloppée par Drizzle. */
function isMissingUser(error: unknown): boolean {
  const code = (e: unknown) => (e as { code?: unknown } | null)?.code;
  return code(error) === "23503" || code((error as { cause?: unknown } | null)?.cause) === "23503";
}

/** Appelé par Stripe, sans session : seule la signature fait foi. */
export async function handleStripeWebhook(request: Request): Promise<Response> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) return refuse(503, "Webhook non configuré.");
  const raw = await readLimitedBody(request, 200_000);
  if (raw === null) return refuse(413, "Message trop long.");
  if (!verifySignature(raw, request.headers.get("stripe-signature"), secret)) {
    return refuse(400, "Signature invalide.");
  }
  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return refuse(400, "Message illisible.");
  }
  const key = stripeKey();
  // Sans clé valide (absente, ou sk_live_ hors production), le mode attendu est inconnu :
  // 503 pour que Stripe réessaie plus tard au lieu de perdre l'événement.
  if (!key) return refuse(503, "Paiement non configuré.");
  const row = subscriptionFromEvent(event, isLiveKey(key));
  if (!row) return json(200, { ignored: true });
  try {
    await withUser(row.userId, (tx) =>
      tx
        .insert(subscriptions)
        .values(row)
        // Stripe ne garantit pas l'ordre : un événement plus ancien n'écrase rien,
        // et un rejouage réécrit les mêmes valeurs (idempotent sans table d'événements).
        .onConflictDoUpdate({
          target: subscriptions.id,
          set: row,
          setWhere: and(
            lte(subscriptions.eventAt, row.eventAt),
            notInArray(subscriptions.status, FINAL),
          ),
        }),
    );
  } catch (error) {
    if (isMissingUser(error)) {
      // Compte supprimé (abonnement résilié juste avant) : rien à garder, Stripe ne doit pas réessayer.
      console.warn("[webhook-stripe] événement pour un compte supprimé : ignoré");
      return json(200, { ignored: true });
    }
    logServerError("webhook-stripe", error);
    // 500 : Stripe renverra l'événement plus tard.
    return refuse(500, "Enregistrement impossible.");
  }
  return json(200, { received: true });
}

const portalBody = z.object({ action: z.enum(["manage", "cancel"]) });

export function portalParams(
  sub: { id: string; customerId: string },
  action: z.infer<typeof portalBody>["action"],
  origin: string,
): URLSearchParams {
  const back = `${origin}/app/settings/billing`;
  const params = new URLSearchParams({ customer: sub.customerId, return_url: back, locale: "fr" });
  if (action === "cancel") {
    // Ouvre directement la page « Annuler l'abonnement » du portail.
    params.set("flow_data[type]", "subscription_cancel");
    params.set("flow_data[subscription_cancel][subscription]", sub.id);
    params.set("flow_data[after_completion][type]", "redirect");
    params.set("flow_data[after_completion][redirect][return_url]", back);
  }
  return params;
}

/** Portail client Stripe : gérer le paiement ou résilier (bouton de résiliation). */
export async function handlePortal(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) return refuse(403, "Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) return refuse(401, "Authentification requise.");
  if (isBetaActive()) return refuse(403, BETA_CLOSED_MESSAGE);
  const key = stripeKey();
  if (!key) return refuse(503, "Le paiement n'est pas configuré.");

  const raw = await readLimitedBody(request, 200);
  let input;
  try {
    input = portalBody.parse(JSON.parse(raw ?? ""));
  } catch {
    return refuse(400, "Demande invalide.");
  }
  const limit = await getRateLimitStorage().consume(`billing:${user.id}`, { window: 60, max: 10 });
  if (!limit.allowed) return refuse(429, "Trop d'essais. Réessaie dans une minute.");

  try {
    const rows = await userSubscriptions(user.id);
    const current = rows.find((r) => ONGOING.includes(r.status));
    const target = current ?? rows[0];
    if (!target) return refuse(404, "Aucun abonnement.");
    if (input.action === "cancel" && !current) {
      return refuse(409, "Aucun abonnement en cours à résilier.");
    }
    const session = await stripeApi(
      key,
      "POST",
      "billing_portal/sessions",
      portalParams(target, input.action, appUrl().origin),
    );
    if (!session.url) throw new Error("Stripe sans url");
    return json(200, { url: session.url });
  } catch (error) {
    logServerError("portail-stripe", error);
    return refuse(502, "Le portail de paiement ne s'ouvre pas. Réessaie dans un instant.");
  }
}

export const CANCEL_FAILED_MESSAGE =
  "La résiliation de votre abonnement a échoué : le compte n'a pas été supprimé. Réessayez dans un instant.";

/**
 * Avant une suppression de compte : résilie tout de suite chaque abonnement non
 * terminé. Lève une erreur si Stripe échoue (le compte ne doit pas être supprimé).
 */
export async function cancelSubscriptionsNow(userId: string): Promise<void> {
  const open = (await userSubscriptions(userId)).filter((r) => !FINAL.includes(r.status));
  if (!open.length) return;
  const key = stripeKey();
  if (!key) throw new Error(CANCEL_FAILED_MESSAGE);
  for (const sub of open) {
    try {
      await stripeApi(key, "DELETE", `subscriptions/${encodeURIComponent(sub.id)}`);
    } catch (error) {
      // Déjà supprimé chez Stripe : rien à résilier.
      if ((error as { code?: unknown }).code === "resource_missing") continue;
      logServerError("resiliation-stripe", error);
      throw new Error(CANCEL_FAILED_MESSAGE);
    }
  }
}
