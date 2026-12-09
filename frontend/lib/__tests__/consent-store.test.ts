// frontend/lib/__tests__/consent-store.test.ts
// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

describe("consent-store", () => {
  beforeEach(() => {
    vi.resetModules();
    document.cookie = "lc_consent=; Path=/; Max-Age=0";
  });

  it("refuse par défaut tant qu'aucun choix n'est fait", async () => {
    const store = await import("@/lib/consent/consent-store");
    store.initConsent();
    expect(store.useConsentState).toBeTypeOf("function");
    expect(store.hasConsent("analytics")).toBe(false);
    expect(store.hasConsent("marketing")).toBe(false);
  });

  it("garde le choix après rechargement", async () => {
    let store = await import("@/lib/consent/consent-store");
    store.initConsent();
    store.acceptAll();
    expect(store.hasConsent("marketing")).toBe(true);

    vi.resetModules();
    store = await import("@/lib/consent/consent-store");
    store.initConsent();
    expect(store.hasConsent("marketing")).toBe(true);
  });

  it("tout refuser coupe tout", async () => {
    const store = await import("@/lib/consent/consent-store");
    store.initConsent();
    store.acceptAll();
    store.rejectAll();
    expect(store.hasConsent("analytics")).toBe(false);
  });
});
