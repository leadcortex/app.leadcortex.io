// drizzle.config.test.ts

import { afterEach, expect, test, vi } from "vitest";

const load = (url: string) => {
  vi.resetModules();
  vi.stubEnv("MIGRATION_DATABASE_URL", url);
  return import("./drizzle.config");
};

afterEach(() => vi.unstubAllEnvs());

test("accepte une base locale", async () => {
  await expect(load("postgres://lc_owner:pw@localhost:5433/leadcortex")).resolves.toBeDefined();
});

test.each([
  "postgres://lc_owner:pw@db.example.com:5432/leadcortex",
  "postgres://lc_owner:pw@localhost:5433/leadcortex?host=db.example.com",
  "postgres://lc_owner:pw@localhost:5433/leadcortex?sslmode=disable&hostaddr=10.0.0.1",
  "postgres://lc_owner:pw@127.0.0.1:5433/leadcortex?HOST=db.example.com",
  "pas une url",
])("refuse %s", async (url) => {
  await expect(load(url)).rejects.toThrow("MIGRATION_DATABASE_URL must target");
});
