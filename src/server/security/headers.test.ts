// src/server/security/headers.test.ts

import { afterEach, describe, expect, test, vi } from "vitest";

import { applySecurityHeaders, secureResponse } from "./headers.server";

afterEach(() => vi.unstubAllEnvs());

describe("applySecurityHeaders", () => {
  test("pose les en-têtes communs", () => {
    const headers = new Headers();
    applySecurityHeaders(headers);
    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
    );
    expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(headers.get("permissions-policy")).toContain("camera=()");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  test.each(["/reset-password", "/reset-password/"])("aucun référent sur %s", (pathname) => {
    const headers = new Headers();
    applySecurityHeaders(headers, pathname);
    expect(headers.get("referrer-policy")).toBe("no-referrer");
  });

  test("Strict-Transport-Security seulement en production", () => {
    vi.stubEnv("NODE_ENV", "development");
    const development = new Headers();
    applySecurityHeaders(development);
    expect(development.has("strict-transport-security")).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    const production = new Headers();
    applySecurityHeaders(production);
    expect(production.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
  });
});

describe("secureResponse", () => {
  test("garde le même objet, dont les redirections du routeur ont besoin", () => {
    const original = new Response("ok");
    const secured = secureResponse(original, "/app");
    expect(secured).toBe(original);
    expect(secured.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("recopie une réponse aux en-têtes figés sans rien perdre", () => {
    const original = Response.redirect("http://localhost:3000/login", 302);
    const secured = secureResponse(original, "/auth/gmail/callback");
    expect(secured.status).toBe(302);
    expect(secured.headers.get("location")).toBe("http://localhost:3000/login");
    expect(secured.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
