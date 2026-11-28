// src/server/security/origin-guard.test.ts

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { originGuard } from "./origin-guard.server";

const APP = "http://localhost:3000";

function call(method: string, headers: Record<string, string>, handlerType = "serverFn") {
  const next = vi.fn(async () => ({ response: new Response("ok") }));
  const request = new Request(`${APP}/_serverFn/abc`, { method, headers });
  return { next, result: originGuard({ request, handlerType, next }) };
}

beforeEach(() => vi.stubEnv("APP_URL", APP));
afterEach(() => vi.unstubAllEnvs());

describe("originGuard", () => {
  test("laisse passer une fonction serveur d'écriture de même origine", async () => {
    const { next, result } = call("POST", { origin: APP });
    await result;
    expect(next).toHaveBeenCalledOnce();
  });

  test.each([
    ["une origine étrangère", { origin: "https://attaquant.example" }],
    ["aucune origine", {}],
    ["une origine invalide", { origin: "null" }],
  ])("refuse en 403 une écriture avec %s", async (_, headers) => {
    const { next, result } = call("POST", headers);
    const response = (await result) as Response;
    expect(next).not.toHaveBeenCalled();
    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Origine de requête invalide." });
  });

  test.each(["PUT", "PATCH", "DELETE"])("contrôle aussi %s", async (method) => {
    const { next, result } = call(method, { origin: "https://attaquant.example" });
    expect(((await result) as Response).status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  test("ne touche pas les lectures de fonctions serveur", async () => {
    const { next, result } = call("GET", {});
    await result;
    expect(next).toHaveBeenCalledOnce();
  });

  test("ne touche pas les pages et routes du routeur", async () => {
    const { next, result } = call("POST", {}, "router");
    await result;
    expect(next).toHaveBeenCalledOnce();
  });
});
