// src/server-entry.test.ts

import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: mocks.fetch } }));

import server from "./server";

const request = new Request("http://localhost:3000/app");

describe("entrée serveur", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  test("en-têtes de sécurité sur une réponse d'erreur levée avec statusCode", async () => {
    mocks.fetch.mockResolvedValue(
      new Response(JSON.stringify({ message: "Not Found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );
    const response = await server.fetch(request, {}, {});
    expect(response.status).toBe(404);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors");
  });

  test("page 500 en français avec en-têtes de sécurité quand le traitement échoue", async () => {
    mocks.fetch.mockRejectedValue(new Error("panne"));
    const response = await server.fetch(request, {}, {});
    expect(response.status).toBe(500);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const html = await response.text();
    expect(html).toContain('lang="fr"');
    expect(html).toContain("Cette page n'a pas pu s'afficher");
  });

  test("page 500 avec en-têtes quand h3 avale l'erreur", async () => {
    mocks.fetch.mockResolvedValue(
      new Response(JSON.stringify({ unhandled: true, message: "HTTPError" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
    );
    const response = await server.fetch(request, {}, {});
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("journal d'erreur en français, sans le message d'origine", async () => {
    mocks.fetch.mockRejectedValue(new Error("secret-dans-le-message"));
    vi.stubEnv("NODE_ENV", "production");
    try {
      await server.fetch(request, {}, {});
    } finally {
      vi.unstubAllEnvs();
    }
    const lines = vi.mocked(console.error).mock.calls.map((args) => args.join(" "));
    expect(lines.join("\n")).toContain("[serveur] erreur interne");
    expect(lines.join("\n")).not.toContain("secret-dans-le-message");
  });
});
