// src/server/billing/stripe.server.test.ts

import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { checkoutParams, stripeKey, subscriptionFromEvent, verifySignature } from "./stripe.server";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "a@b.test" };

const event = (patch: Record<string, unknown> = {}) => ({
  type: "customer.subscription.updated",
  livemode: false,
  created: 1_800_000_000,
  data: {
    object: {
      id: "sub_1",
      customer: "cus_1",
      status: "trialing",
      trial_end: 1_800_600_000,
      items: { data: [{ current_period_end: 1_800_600_000 }] },
      metadata: { user_id: USER.id, plan_id: "founder", cycle: "annual" },
    },
  },
  ...patch,
});

describe("Stripe en test", () => {
  it("n'accepte que les clés de test", () => {
    expect(stripeKey({ STRIPE_SECRET_KEY: " sk_test_abc " } as NodeJS.ProcessEnv)).toBe(
      "sk_test_abc",
    );
    expect(stripeKey({ STRIPE_SECRET_KEY: "sk_live_abc" } as NodeJS.ProcessEnv)).toBeNull();
    expect(stripeKey({} as NodeJS.ProcessEnv)).toBeNull();
    const prod = { STRIPE_SECRET_KEY: "sk_live_abc", NODE_ENV: "production" } as NodeJS.ProcessEnv;
    expect(stripeKey(prod)).toBe("sk_live_abc");
  });

  it("calcule le prix côté serveur, avec l'essai de 7 jours une seule fois", () => {
    const first = checkoutParams("founder", "annual", USER, "http://localhost:3000", true);
    expect(first.get("line_items[0][price_data][unit_amount]")).toBe("38388");
    expect(first.get("line_items[0][price_data][recurring][interval]")).toBe("year");
    expect(first.get("subscription_data[trial_period_days]")).toBe("7");
    expect(first.get("subscription_data[metadata][user_id]")).toBe(USER.id);
    const again = checkoutParams("starter", "monthly", USER, "http://localhost:3000", false);
    expect(again.get("line_items[0][price_data][unit_amount]")).toBe("1999");
    expect(again.has("subscription_data[trial_period_days]")).toBe(false);
  });

  it("refuse une signature fausse, ancienne ou absente", () => {
    const body = '{"a":1}';
    const sign = (time: number, secret = "whsec_x") =>
      `t=${time},v1=${createHmac("sha256", secret).update(`${time}.${body}`).digest("hex")}`;
    expect(verifySignature(body, sign(1000), "whsec_x", 1000)).toBe(true);
    expect(verifySignature(`${body} `, sign(1000), "whsec_x", 1000)).toBe(false);
    expect(verifySignature(body, sign(1000, "whsec_y"), "whsec_x", 1000)).toBe(false);
    expect(verifySignature(body, sign(1000), "whsec_x", 1000 + 301)).toBe(false);
    expect(verifySignature(body, null, "whsec_x", 1000)).toBe(false);
    expect(verifySignature(body, "t=1000,v1=zz", "whsec_x", 1000)).toBe(false);
  });

  it("lit un abonnement de test et ignore le reste", () => {
    expect(subscriptionFromEvent(event())).toMatchObject({
      id: "sub_1",
      userId: USER.id,
      planId: "founder",
      cycle: "annual",
      status: "trialing",
      periodEnd: new Date(1_800_600_000_000),
    });
    expect(subscriptionFromEvent(event({ livemode: true }))).toBeNull();
    expect(subscriptionFromEvent(event({ livemode: true }), true)).not.toBeNull();
    expect(subscriptionFromEvent(event(), true)).toBeNull();
    expect(subscriptionFromEvent(event({ type: "invoice.paid" }))).toBeNull();
    expect(subscriptionFromEvent({ nimporte: "quoi" })).toBeNull();
  });
});
