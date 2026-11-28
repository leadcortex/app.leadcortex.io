// src/server/onboarding/key-hint.test.ts

import { expect, test } from "vitest";

import { keyHint } from "./key-hint.server";

test("les 4 derniers caractères seulement à partir de 16 caractères", () => {
  expect(keyHint("sk-1234567890abc")).toBe("0abc");
  expect(keyHint("sk-1234567890ab")).toBe("");
});
