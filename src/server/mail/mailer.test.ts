// src/server/mail/mailer.test.ts

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { sendMail } from "./mailer.server";

const { send, createTransport } = vi.hoisted(() => {
  const send = vi.fn();
  return { send, createTransport: vi.fn(() => ({ sendMail: send })) };
});

vi.mock("nodemailer", () => ({ createTransport }));

const message = { subject: "Sujet", text: "Texte" };

beforeEach(() => {
  vi.stubEnv("SMTP_HOST", "127.0.0.1");
  vi.stubEnv("SMTP_PORT", "1025");
  vi.stubEnv("SMTP_FROM", "Sonavit <no-reply@leadcortex.localhost>");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

test("le destinataire est transmis comme une adresse unique", async () => {
  await sendMail({ to: "a@x.test", ...message });
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ to: { name: "", address: "a@x.test" } }),
  );
});

describe.each([
  ["une virgule", "a@x.test,evil@y.test"],
  ["une virgule et une espace", "a@x.test, evil@y.test"],
  ["une syntaxe de groupe", "groupe:a@x.test,evil@y.test;"],
  ["un point-virgule", "a@x.test;evil@y.test"],
  ["un retour à la ligne", "a@x.test\r\nBcc:evil@y.test"],
  ["des chevrons", "<evil@y.test>"],
  ["une espace", "a@x.test evil@y.test"],
  ["des guillemets", '"a b"@x.test'],
  ["un commentaire", "a@x.test(evil@y.test)"],
  ["une barre oblique inverse", "a\\@x.test"],
  ["un littéral IP", "a@[127.0.0.1]"],
  ["un séparateur Unicode", "a@x .test"],
  ["aucun arobase", "x.test"],
  ["deux arobases", "a@b@x.test"],
  ["un domaine sans point", "a@localhost"],
  ["une adresse vide", ""],
  ["une adresse trop longue", `${"a".repeat(64)}@${"b".repeat(190)}.test`],
])("destinataire avec %s", (_, to) => {
  test("est refusé sans envoi ni adresse dans l'erreur", async () => {
    const error = await sendMail({ to, ...message }).then(
      () => undefined,
      (reason: Error) => reason,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).not.toMatch(/@|x\.test|y\.test/);
    expect(createTransport).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

test("en production, refuse d'ignorer un e-mail faute de SMTP", async () => {
  vi.stubEnv("SMTP_HOST", "");
  vi.stubEnv("NODE_ENV", "production");
  await expect(sendMail({ to: "a@x.test", ...message })).rejects.toThrow(/SMTP_HOST/);
  expect(createTransport).not.toHaveBeenCalled();
});

describe("SMTP hébergé", () => {
  test("transmet les identifiants et exige le chiffrement hors du poste local", async () => {
    vi.stubEnv("SMTP_HOST", "smtp-relay.brevo.com");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "user@smtp-brevo.com");
    vi.stubEnv("SMTP_PASS", "cle-smtp");
    await sendMail({ to: "a@x.test", ...message });
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        requireTLS: true,
        auth: { user: "user@smtp-brevo.com", pass: "cle-smtp" },
      }),
    );
  });

  test("refuse un identifiant sans mot de passe", async () => {
    vi.stubEnv("SMTP_USER", "user@smtp-brevo.com");
    vi.stubEnv("SMTP_PASS", "");
    await expect(sendMail({ to: "a@x.test", ...message })).rejects.toThrow(/SMTP_USER/);
    expect(createTransport).not.toHaveBeenCalled();
  });

  test("reste sans chiffrement ni identifiants en local", async () => {
    await sendMail({ to: "a@x.test", ...message });
    const options = (createTransport.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(options.requireTLS).toBe(false);
    expect(options).not.toHaveProperty("auth");
  });
});
