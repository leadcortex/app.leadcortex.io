// src/server/security/client-ip.test.ts

import { serve } from "srvx/node";
import { afterEach, expect, test, vi } from "vitest";

import { CLIENT_IP_HEADER, withClientIp } from "./client-ip.server";

function forgedRequest() {
  return new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "1.2.3.4",
      [CLIENT_IP_HEADER]: "5.6.7.8",
    },
    body: JSON.stringify({ email: "a@test.localhost" }),
  });
}

function forwarded(value: string) {
  return new Request("http://localhost:3000/api/auth/ok", {
    headers: { "x-forwarded-for": value, [CLIENT_IP_HEADER]: "5.6.7.8" },
  });
}

afterEach(() => vi.unstubAllEnvs());

test("un en-tête forgé est remplacé par l'adresse fournie", async () => {
  const request = withClientIp(forgedRequest(), "203.0.113.9");

  expect(request.headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.9");
  expect(request.headers.get("x-forwarded-for")).toBeNull();
  expect(request.method).toBe("POST");
  expect(request.url).toBe("http://localhost:3000/api/auth/sign-in/email");
  expect(await request.json()).toEqual({ email: "a@test.localhost" });
});

test("sans adresse, aucun en-tête ne subsiste", () => {
  const request = withClientIp(forgedRequest(), undefined);

  expect(request.headers.get(CLIENT_IP_HEADER)).toBeNull();
  expect(request.headers.get("x-forwarded-for")).toBeNull();
  expect(request.headers.get("content-type")).toBe("application/json");
});

test("une adresse vide ne crée pas d'en-tête", () => {
  expect(withClientIp(forgedRequest(), "").headers.get(CLIENT_IP_HEADER)).toBeNull();
});

test("fonctionne avec une requête du serveur Node réel (srvx)", async () => {
  const server = serve({
    port: 0,
    hostname: "127.0.0.1",
    silent: true,
    fetch: async (incoming) => {
      const request = withClientIp(incoming, "203.0.113.9");
      return Response.json({
        method: request.method,
        ip: request.headers.get(CLIENT_IP_HEADER),
        forwarded: request.headers.get("x-forwarded-for"),
        body: request.method === "POST" ? await request.text() : null,
      });
    },
  });
  await server.ready();
  try {
    const url = new URL("/api/auth/sign-in/email", server.url);
    const post = await fetch(url, {
      method: "POST",
      headers: { "x-forwarded-for": "1.2.3.4", [CLIENT_IP_HEADER]: "5.6.7.8" },
      body: '{"email":"a@test.localhost"}',
    });
    expect(await post.json()).toEqual({
      method: "POST",
      ip: "203.0.113.9",
      forwarded: null,
      body: '{"email":"a@test.localhost"}',
    });

    const get = await fetch(new URL("/api/auth/ok", server.url));
    expect(await get.json()).toMatchObject({ method: "GET", ip: "203.0.113.9", body: null });
  } finally {
    await server.close(true);
  }
});

test("derrière un proxy de confiance, seul le dernier saut de X-Forwarded-For compte", () => {
  vi.stubEnv("TRUSTED_PROXY", "true");
  const request = withClientIp(forwarded("1.2.3.4, 198.51.100.7"), "10.0.0.2");

  expect(request.headers.get(CLIENT_IP_HEADER)).toBe("198.51.100.7");
  expect(request.headers.get("x-forwarded-for")).toBeNull();
});

test.each(["", "false", "1"])("TRUSTED_PROXY=%j : X-Forwarded-For est ignoré", (value) => {
  vi.stubEnv("TRUSTED_PROXY", value);
  const request = withClientIp(forwarded("198.51.100.7"), "203.0.113.9");

  expect(request.headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.9");
});

test.each(["", "inconnu", "198.51.100.7, "])(
  "proxy de confiance sans dernier saut valide (%j) : adresse du socket",
  (value) => {
    vi.stubEnv("TRUSTED_PROXY", "true");
    const request = withClientIp(forwarded(value), "10.0.0.2");

    expect(request.headers.get(CLIENT_IP_HEADER)).toBe("10.0.0.2");
  },
);
