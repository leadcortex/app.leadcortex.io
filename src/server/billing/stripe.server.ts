// src/server/billing/stripe.server.ts
//
// Abonnements Stripe, en mode TEST seulement : page de paiement hébergée par
// Stripe, puis webhook signé qui tient la table subscriptions à jour.
// L'API est appelée par fetch : un appel et une signature, sans dépendance.
// shortcut: supprimer un compte ne résilie pas l'abonnement chez Stripe ;
// à ajouter avant d'accepter de vraies clés.

import { createHmac, timingSafeEqual } from "node:crypto";
import { desc, eq, lte } from "drizzle-orm";
import { z } from "zod";

import { getPlan } from "../../../frontend/lib/data/pricing-strategy";
import { getCurrentUser } from "../auth/session.server";
import { subscriptions } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { appUrl, isSameOriginRequest, readLimitedBody } from "../http/web.server";
import { logServerError } from "../security/log-error.server";
import { getRateLimitStorage } from "../security/rate-limit.server";

const TRIAL_DAYS = 7;
const SIGNATURE_TOLERANCE_S = 300;
/** Tant qu'un abonnement a un de ces états, on n'en ouvre pas un second. */
const ONGOING = ["trialing", "active", "past_due"];

const planId = z.enum(["starter", "founder", "studio"]);
const cycle = z.enum(["monthly", "annual"]);
const checkoutBody = z.object({ planId, cycle });

export function stripeKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env.STRIPE_SECRET_KEY?.trim();
  return key && /^(sk|rk)_test_/.test(key) ? key : null;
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
    "line_items[0][quantity]": "1",
    [`${item}[currency]`]: "eur",
    [`${item}[unit_amount]`]: String(Math.round(price * 100)),
    [`${item}[recurring][interval]`]: annual ? "year" : "month",
    [`${item}[product_data][name]`]: `LeadCortex ${plan.name}`,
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
  livemode: z.literal(false),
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

export function subscriptionFromEvent(event: unknown) {
  const parsed = subscriptionEvent.safeParse(event);
  if (!parsed.success) return null;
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
  if (!stripeKey()) return json(200, { enabled: false, subscription: null });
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
    return json(200, { enabled: true, subscription });
  } catch (error) {
    logServerError("abonnement", error);
    return json(200, { enabled: true, subscription: null });
  }
}

export async function handleCheckout(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) return refuse(403, "Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) return refuse(401, "Authentification requise.");
  const key = stripeKey();
  if (!key) return refuse(503, "Le paiement de test n'est pas configuré.");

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
    const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: checkoutParams(input.planId, input.cycle, user, appUrl().origin, rows.length === 0),
      signal: AbortSignal.timeout(20_000),
    });
    const session = (await response.json()) as { url?: string; error?: { message?: string } };
    if (!response.ok || !session.url) {
      throw new Error(`Stripe ${response.status} : ${session.error?.message}`);
    }
    return json(200, { url: session.url });
  } catch (error) {
    logServerError("paiement", error);
    return refuse(502, "La page de paiement ne s'ouvre pas. Réessaie dans un instant.");
  }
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
  const row = subscriptionFromEvent(event);
  if (!row) return json(200, { ignored: true });
  try {
    await withUser(row.userId, (tx) =>
      tx
        .insert(subscriptions)
        .values(row)
        // Stripe ne garantit pas l'ordre : un événement plus ancien n'écrase rien.
        .onConflictDoUpdate({
          target: subscriptions.id,
          set: row,
          setWhere: lte(subscriptions.eventAt, row.eventAt),
        }),
    );
  } catch (error) {
    logServerError("webhook-stripe", error);
    // 500 : Stripe renverra l'événement plus tard.
    return refuse(500, "Enregistrement impossible.");
  }
  return json(200, { received: true });
}
