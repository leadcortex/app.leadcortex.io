// src/server/auth/auth-emails.test.ts

import { describe, expect, test } from "vitest";

import { existingAccountEmail, resetPasswordEmail, verificationEmail } from "./auth-emails";

const url = "http://localhost:3000/api/auth/lien?token=abc123&callbackURL=%2Fdashboard";

describe.each([
  ["confirmation", verificationEmail],
  ["mot de passe oublié", resetPasswordEmail],
  ["compte existant", existingAccountEmail],
])("e-mail de %s", (_, build) => {
  test("contient le lien exact, seul sur sa ligne", () => {
    expect(build(url).text.split("\n")).toContain(url);
  });

  test("invite à ignorer un message non demandé", () => {
    expect(build(url).text).toContain("ignorez ce message");
  });

  test("a un sujet, sans le lien", () => {
    expect(build(url).subject).toContain("LeadCortex");
    expect(build(url).subject).not.toContain("http");
  });
});
