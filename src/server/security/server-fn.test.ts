// src/server/security/server-fn.test.ts

import { expect, test } from "vitest";

import { isEmptyServerFnPath, isUnknownServerFn } from "./server-fn.server";

test.each([
  "Server function info not found for abc",
  "Server function not accessible from client: abc",
  "Invalid server function ID: abc",
])("reconnaît un identifiant inconnu : %s", (message) => {
  expect(isUnknownServerFn(new Error(message))).toBe(true);
});

test("une autre erreur reste une erreur interne", () => {
  expect(isUnknownServerFn(new Error("base indisponible"))).toBe(false);
  expect(isUnknownServerFn("Server function info not found for abc")).toBe(false);
});

test("reconnaît un identifiant vide", () => {
  expect(isEmptyServerFnPath("/_serverFn/")).toBe(true);
  expect(isEmptyServerFnPath("/_serverFn//x")).toBe(true);
  expect(isEmptyServerFnPath("/_serverFn/abc")).toBe(false);
  expect(isEmptyServerFnPath("/app")).toBe(false);
  expect(isEmptyServerFnPath(undefined)).toBe(false);
});
