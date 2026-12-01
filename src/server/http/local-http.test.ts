// src/server/http/local-http.test.ts

import { afterEach, expect, test, vi } from "vitest";

import { sslMode } from "../db/database.server";
import { appUrl } from "./web.server";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("en production, APP_URL en http est refusé sans autorisation locale", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  expect(() => appUrl()).toThrow("HTTPS");
});

test("APP_LOCAL_HTTP autorise http seulement pour localhost", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_LOCAL_HTTP", "true");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  expect(appUrl().origin).toBe("http://localhost:3000");
  vi.stubEnv("APP_URL", "http://app.example.com");
  expect(() => appUrl()).toThrow("localhost");
  vi.stubEnv("APP_URL", "https://app.example.com");
  expect(appUrl().origin).toBe("https://app.example.com");
});

test("SSL de la base désactivable seulement pour un hôte Docker interne", () => {
  expect(sslMode("localhost")).toBe(false);
  expect(sslMode("postgres")).toBe("require");
  expect(sslMode("db.example.com")).toBe("require");
  vi.stubEnv("DATABASE_SSL", "disable");
  expect(sslMode("postgres")).toBe(false);
  expect(() => sslMode("db.example.com")).toThrow("internal");
  expect(() => sslMode("10.0.0.5")).toThrow("internal");
  expect(() => sslMode("redis")).toThrow("internal");
  expect(() => sslMode("db")).toThrow("internal");
});
