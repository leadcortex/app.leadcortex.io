// src/server/mail/mail-send.test.ts

import { describe, expect, test } from "vitest";

import { createMemoryRateLimitStorage } from "../security/rate-limit.server";
import { consumeMailSendQuota, MAIL_SEND_RULE, parseMailSendInput } from "./mail-send.server";

describe("consumeMailSendQuota", () => {
  test("bloque au-delà de 20 envois par minute, par utilisateur", async () => {
    let now = 0;
    const storage = createMemoryRateLimitStorage(() => now);
    for (let i = 0; i < MAIL_SEND_RULE.max; i++) {
      expect(await consumeMailSendQuota("u1", storage)).toBeNull();
    }
    expect(await consumeMailSendQuota("u1", storage)).toBe(60);
    expect(await consumeMailSendQuota("u2", storage)).toBeNull();
    now = 60_000;
    expect(await consumeMailSendQuota("u1", storage)).toBeNull();
  });
});

describe("parseMailSendInput", () => {
  test("accepte un envoi normal et retire les champs inconnus", () => {
    const parsed = parseMailSendInput({ accountId: "a", to: "x@y.fr", draftId: null, extra: 1 });
    expect(parsed).toMatchObject({ to: "x@y.fr", cc: "", subject: "", draftId: undefined });
    expect(parsed).not.toHaveProperty("extra");
  });

  test.each([
    { to: 42 },
    { draftId: "../x" },
    { mode: "spam" },
    { attachments: Array.from({ length: 21 }, () => ({ name: "a", mime: "b", data: "" })) },
    null,
  ])("refuse %j", (input) => {
    expect(parseMailSendInput(input)).toBeNull();
  });
});
