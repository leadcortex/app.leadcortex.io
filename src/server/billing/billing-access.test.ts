// src/server/billing/billing-access.test.ts
// Garde d'abonnement, portail de résiliation et suppression de compte qui résilie
// d'abord : base et Stripe simulés, aucune vraie clé.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

const mocks = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  deleted: [] as string[],
  offered: null as Date | null,
}));

vi.mock("../db/with-user.server", () => {
  // Chaîne Drizzle minimale : select…where(…).orderBy(…) et delete…returning().
  const query = {
    from: () => query,
    where: () => Object.assign(Promise.resolve(mocks.rows), { orderBy: async () => mocks.rows }),
  };
  const tx = {
    select: () => query,
    delete: () => ({
      where: () => ({
        returning: async () => {
          mocks.deleted.push("compte");
          return [{ id: USER }];
        },
      }),
    }),
  };
  return { withUser: (_id: string, work: (t: unknown) => unknown) => work(tx) };
});
vi.mock("./complimentary.server", () => ({ complimentaryUntil: async () => mocks.offered }));
vi.mock("../auth/session.server", () => ({
  getCurrentUser: async () => ({ id: USER, email: "a@b.test" }),
  listSignInMethods: async () => [],
}));
vi.mock("../http/web.server", () => ({
  appUrl: () => new URL("https://app.example.test"),
  isSameOriginRequest: () => true,
  readLimitedBody: (request: Request) => request.text(),
}));
vi.mock("../security/rate-limit.server", () => ({
  getRateLimitStorage: () => ({ consume: async () => ({ allowed: true, retryAfter: null }) }),
}));

import { deleteAccountForRequest } from "../account/privacy.server";
import { assertCreateQuota } from "../security/create-quota.server";
import { grantsAccess, hasPaidAccess, PaymentRequiredError } from "./access.server";
import {
  CANCEL_FAILED_MESSAGE,
  handleCheckout,
  handlePortal,
  handleStripeWebhook,
} from "./stripe.server";

const USER = "11111111-1111-4111-8111-111111111111";
const DAY = 86_400_000;
const sub = (status: string, patch: Record<string, unknown> = {}) => ({
  id: "sub_1",
  customerId: "cus_1",
  status,
  periodEnd: new Date(Date.now() + 10 * DAY),
  trialEnd: null,
  ...patch,
});
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://app.example.test${url}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const fetchMock = vi.fn();
beforeEach(() => {
  mocks.rows = [];
  mocks.deleted = [];
  mocks.offered = null;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_faux");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("garde d'abonnement", () => {
  it("statuts payants seulement, et pas après la fin de période + 3 jours", () => {
    expect(grantsAccess(sub("active"))).toBe(true);
    expect(grantsAccess(sub("trialing"))).toBe(true);
    expect(grantsAccess(sub("past_due"))).toBe(true);
    for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused"]) {
      expect(grantsAccess(sub(status))).toBe(false);
    }
    expect(grantsAccess(sub("active", { periodEnd: new Date(Date.now() - 4 * DAY) }))).toBe(false);
  });

  it("sans abonnement : création refusée", async () => {
    await expect(hasPaidAccess(USER)).resolves.toBe(false);
    await expect(assertCreateQuota("prospects", USER)).rejects.toBeInstanceOf(PaymentRequiredError);
    mocks.rows = [sub("canceled")];
    await expect(hasPaidAccess(USER)).resolves.toBe(false);
    mocks.rows = [sub("active")];
    await expect(assertCreateQuota("prospects", USER)).resolves.toBeUndefined();
  });

  it("Stripe non configuré : fermé en production, ouvert en dev", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    await expect(hasPaidAccess(USER)).resolves.toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    await expect(hasPaidAccess(USER)).resolves.toBe(true);
  });

  it("accès offert en cours : ouvert, même en production sans Stripe", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    mocks.offered = new Date(Date.now() + DAY);
    await expect(hasPaidAccess(USER)).resolves.toBe(true);
  });
});

describe("bêta gratuite", () => {
  const closed = async (response: Response) => {
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: string }).error).toMatch(/Bêta gratuite/);
  };

  it("bêta en cours : accès complet sans abonnement, même en production sans Stripe", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETA_MODE", "true");
    vi.stubEnv("BETA_END_DATE", new Date(Date.now() + DAY).toISOString());
    await expect(hasPaidAccess(USER)).resolves.toBe(true);
    await expect(assertCreateQuota("prospects", USER)).resolves.toBeUndefined();
  });

  it("bêta terminée (date passée) : retour au flux normal", async () => {
    vi.stubEnv("BETA_MODE", "true");
    vi.stubEnv("BETA_END_DATE", new Date(Date.now() - DAY).toISOString());
    await expect(hasPaidAccess(USER)).resolves.toBe(false);
    mocks.rows = [sub("trialing")];
    await expect(hasPaidAccess(USER)).resolves.toBe(true);
  });

  it("paiement et portail fermés : aucune session Stripe", async () => {
    vi.stubEnv("BETA_MODE", "true");
    await closed(
      await handleCheckout(post("/api/billing/checkout", { planId: "starter", cycle: "monthly" })),
    );
    mocks.rows = [sub("active")];
    await closed(await handlePortal(post("/api/billing/portal", { action: "manage" })));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("résiliation", () => {
  it("ouvre la page d'annulation du portail Stripe, retour fixe sur notre domaine", async () => {
    mocks.rows = [sub("active")];
    fetchMock.mockResolvedValue(Response.json({ url: "https://billing.stripe.com/p/x" }));
    const response = await handlePortal(post("/api/billing/portal", { action: "cancel" }));
    expect(await response.json()).toEqual({ url: "https://billing.stripe.com/p/x" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.stripe.com/v1/billing_portal/sessions");
    const body = init.body as URLSearchParams;
    expect(body.get("customer")).toBe("cus_1");
    expect(body.get("flow_data[type]")).toBe("subscription_cancel");
    expect(body.get("flow_data[subscription_cancel][subscription]")).toBe("sub_1");
    expect(body.get("return_url")).toBe("https://app.example.test/app/settings/billing");
  });

  it("refuse une action inconnue ou sans abonnement en cours", async () => {
    expect((await handlePortal(post("/api/billing/portal", { action: "x" }))).status).toBe(400);
    mocks.rows = [sub("canceled")];
    expect((await handlePortal(post("/api/billing/portal", { action: "cancel" }))).status).toBe(
      409,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("suppression de compte", () => {
  const request = () => post("/_serverFn/x", { confirm: "SUPPRIMER" });

  it("résilie Stripe immédiatement, puis supprime", async () => {
    mocks.rows = [sub("active")];
    fetchMock.mockResolvedValue(Response.json({ id: "sub_1", status: "canceled" }));
    await expect(deleteAccountForRequest(request())).resolves.toEqual({ deleted: true });
    expect(fetchMock.mock.calls[0]![0]).toBe("https://api.stripe.com/v1/subscriptions/sub_1");
    expect(fetchMock.mock.calls[0]![1].method).toBe("DELETE");
    expect(mocks.deleted).toEqual(["compte"]);
  });

  it("si Stripe échoue, ne supprime rien et le dit", async () => {
    mocks.rows = [sub("active")];
    fetchMock.mockResolvedValue(Response.json({ error: { code: "api_error" } }, { status: 500 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(deleteAccountForRequest(request())).rejects.toThrow(CANCEL_FAILED_MESSAGE);
    expect(mocks.deleted).toEqual([]);
  });

  it("sans abonnement ouvert, supprime sans appeler Stripe", async () => {
    mocks.rows = [sub("canceled")];
    await deleteAccountForRequest(request());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.deleted).toEqual(["compte"]);
  });
});

describe("webhook", () => {
  it("refuse une signature invalide ou absente", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_faux");
    const bad = post("/api/billing/webhook", "{}", { "stripe-signature": "t=1,v1=00" });
    expect((await handleStripeWebhook(bad)).status).toBe(400);
    expect((await handleStripeWebhook(post("/api/billing/webhook", "{}"))).status).toBe(400);
  });

  it("répond 503 sans clé Stripe valide, pour que Stripe réessaie", async () => {
    const secret = "whsec_faux";
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const body = "{}";
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    const signed = post("/api/billing/webhook", body, { "stripe-signature": `t=${t},v1=${v1}` });
    expect((await handleStripeWebhook(signed)).status).toBe(503);
  });
});
