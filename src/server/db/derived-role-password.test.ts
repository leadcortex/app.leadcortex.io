// src/server/db/derived-role-password.test.ts

import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

import { derivedRolePassword } from "./database.server";

test("le mot de passe dérivé est stable, propre à chaque rôle, et calculé comme dans prepare-db", () => {
  const a = derivedRolePassword("lc_app", "secret");
  expect(a).toMatch(/^[0-9a-f]{64}$/);
  expect(derivedRolePassword("lc_app", "secret")).toBe(a);
  expect(derivedRolePassword("lc_auth", "secret")).not.toBe(a);
  expect(derivedRolePassword("lc_app", "autre")).not.toBe(a);
  const script = readFileSync("scripts/prepare-db.mjs", "utf8");
  expect(script).toContain("`leadcortex-db-role:${role}`");
});
