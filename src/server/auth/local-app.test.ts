// src/server/auth/local-app.test.ts

import { expect, test } from "vitest";

import { isLocalApp } from "./local-app.server";

test("la connexion rapide n'existe que si le site tourne en localhost", () => {
  expect(isLocalApp({ APP_URL: "http://localhost:3000" } as NodeJS.ProcessEnv)).toBe(true);
  expect(isLocalApp({ APP_URL: "http://127.0.0.1:3000" } as NodeJS.ProcessEnv)).toBe(true);
  expect(isLocalApp({ APP_URL: "https://leadcortex.onrender.com" } as NodeJS.ProcessEnv)).toBe(
    false,
  );
  expect(isLocalApp({ APP_URL: "https://localhost.evil.com" } as NodeJS.ProcessEnv)).toBe(false);
  expect(isLocalApp({} as NodeJS.ProcessEnv)).toBe(false);
});
