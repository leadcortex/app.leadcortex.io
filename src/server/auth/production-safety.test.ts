// src/server/auth/production-safety.test.ts

import { afterEach, expect, test, vi } from "vitest";

import { isLocalApp } from "./local-app.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.doUnmock("./better-auth.server");
});

test("en production, rien n'est considéré comme local, même avec APP_URL en localhost", () => {
  const env = { APP_URL: "http://localhost:3000", NODE_ENV: "production" } as NodeJS.ProcessEnv;
  expect(isLocalApp(env)).toBe(false);
});

test("dev-login : 404 en production, même appelé depuis localhost, sans toucher à l'authentification", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  const getBetterAuth = vi.fn();
  vi.doMock("./better-auth.server", () => ({ getBetterAuth }));
  const { handleDevLogin } = await import("./dev-login.server");
  const response = await handleDevLogin(new Request("http://localhost:3000/api/dev-login"));
  expect(response.status).toBe(404);
  expect(getBetterAuth).not.toHaveBeenCalled();
});

test("cookies de session en production : __Secure-, Secure, HttpOnly, SameSite=Lax, 7 jours", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_URL", "https://app.leadcortex.test");
  vi.stubEnv("BETTER_AUTH_SECRET", "secret-de-test-assez-long-pour-better-auth-0123456789");
  vi.stubEnv("AUTH_DATABASE_URL", "postgres://lc_auth:x@127.0.0.1:1/test");
  vi.stubEnv("REDIS_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { getBetterAuth } = await import("./better-auth.server");
  const ctx = await getBetterAuth().$context;
  const { sessionToken } = ctx.authCookies;
  expect(sessionToken.name).toBe("__Secure-better-auth.session_token");
  expect(sessionToken.attributes).toMatchObject({ secure: true, httpOnly: true, sameSite: "lax" });
  expect(ctx.sessionConfig.expiresIn).toBe(60 * 60 * 24 * 7);
  expect(ctx.rateLimit.enabled).toBe(true);
}, 20_000);
