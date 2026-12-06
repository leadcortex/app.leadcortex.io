// src/server/billing/stripe-webhook.itest.ts
// Webhook Stripe sur une vraie base : rejouage et événement ancien ignorés,
// état final jamais rouvert, compte supprimé sans erreur, garde d'abonnement.

import "dotenv/config";
import { createHmac, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { subscriptions, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import { hasPaidAccess } from "./access.server";
import { handleStripeWebhook } from "./stripe.server";

const SECRET = "whsec_test_itest";
const userId = randomUUID();
const ghostId = randomUUID();
const subId = `sub_${userId}`;

function send(status: string, created: number, owner = userId, id = subId) {
  const body = JSON.stringify({
    id: `evt_${randomUUID()}`,
    type: "customer.subscription.updated",
    livemode: false,
    created,
    data: {
      object: {
        id,
        customer: "cus_itest",
        status,
        current_period_end: Math.floor(Date.now() / 1000) + 30 * 86_400,
        metadata: { user_id: owner, plan_id: "founder", cycle: "monthly" },
      },
    },
  });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", SECRET).update(`${t}.${body}`).digest("hex");
  return handleStripeWebhook(
    new Request("https://app.example.test/api/billing/webhook", {
      method: "POST",
      headers: { "stripe-signature": `t=${t},v1=${v1}` },
      body,
    }),
  );
}

const status = async () =>
  (
    await withUser(userId, (tx) =>
      tx.select().from(subscriptions).where(eq(subscriptions.id, subId)),
    )
  )[0]?.status;

beforeAll(async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_faux");
  await getAuthDatabase()
    .insert(users)
    .values({ id: userId, email: `w-${userId}@compte.test` });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userId, ghostId]));
});

describe("webhook Stripe", () => {
  test("sans abonnement : pas d'accès payant", async () => {
    expect(await hasPaidAccess(userId)).toBe(false);
  });

  test("abonnement actif : accès ouvert", async () => {
    expect((await send("active", 1_000)).status).toBe(200);
    expect(await status()).toBe("active");
    expect(await hasPaidAccess(userId)).toBe(true);
  });

  test("événement plus ancien ignoré, rejouage sans effet", async () => {
    await send("past_due", 2_000);
    expect((await send("incomplete", 1_500)).status).toBe(200);
    expect(await status()).toBe("past_due");
    await send("past_due", 2_000);
    expect(await status()).toBe("past_due");
  });

  test("résilié reste résilié, même face à un événement tardif", async () => {
    await send("canceled", 3_000);
    expect(await hasPaidAccess(userId)).toBe(false);
    await send("active", 3_000);
    await send("active", 4_000);
    expect(await status()).toBe("canceled");
  });

  test("compte supprimé : 200, rien d'écrit", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await send("active", 5_000, ghostId, `sub_${ghostId}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ignored: true });
  });
});
