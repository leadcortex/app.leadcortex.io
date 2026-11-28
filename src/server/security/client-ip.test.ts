// src/server/security/client-ip.test.ts

import { expect, test } from "vitest";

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
