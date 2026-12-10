// src/server/sequences/sending-rules.test.ts

import { describe, expect, test } from "vitest";

import type { GmailMessage } from "../mail/gmail-mime.server";
import { isCronAuthorized } from "./cron.server";
import {
  DAILY_CAP_DEFAULT,
  classifyIncoming,
  dailyCap,
  emailHash,
  isBusinessTime,
  mayEmailNow,
  nextBusinessTime,
  nextRunAt,
  parisDayStart,
  readThread,
  replySubject,
  sendGapMs,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from "./sending-rules";

const at = (iso: string) => new Date(iso);
const msg = (headers: Record<string, string>, labelIds: string[] = ["INBOX"]): GmailMessage => ({
  id: "m",
  threadId: "t",
  labelIds,
  payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) },
});

describe("heures ouvrées (Paris)", () => {
  test("lundi-vendredi 8 h-18 h, heure d'hiver et d'été", () => {
    expect(isBusinessTime(at("2026-12-09T07:00:00Z"))).toBe(true); // mer. 8 h Paris
    expect(isBusinessTime(at("2026-12-09T06:59:00Z"))).toBe(false); // 7 h 59
    expect(isBusinessTime(at("2026-12-09T17:00:00Z"))).toBe(false); // 18 h
    expect(isBusinessTime(at("2026-12-12T10:00:00Z"))).toBe(false); // samedi
    expect(isBusinessTime(at("2026-07-01T06:30:00Z"))).toBe(true); // été : 8 h 30
  });

  test("prochain créneau : vendredi soir → lundi 8 h", () => {
    expect(nextBusinessTime(at("2026-12-11T18:00:00Z")).toISOString()).toBe(
      "2026-12-14T07:00:00.000Z",
    );
    const open = at("2026-12-09T10:00:00Z");
    expect(nextBusinessTime(open)).toEqual(open);
  });

  test("début de journée à Paris, y compris jour de changement d'heure", () => {
    expect(parisDayStart(at("2026-12-09T15:00:00Z")).toISOString()).toBe(
      "2026-12-08T23:00:00.000Z",
    );
    expect(parisDayStart(at("2026-07-01T00:30:00Z")).toISOString()).toBe(
      "2026-06-30T22:00:00.000Z",
    );
    expect(parisDayStart(at("2026-03-29T12:00:00Z")).toISOString()).toBe(
      "2026-03-28T23:00:00.000Z",
    );
  });
});

describe("plafond et espacement", () => {
  test("plafond par défaut 50, borné à 100", () => {
    expect(dailyCap(undefined)).toBe(DAILY_CAP_DEFAULT);
    expect(dailyCap(0)).toBe(DAILY_CAP_DEFAULT);
    expect(dailyCap(500)).toBe(100);
    expect(dailyCap(20)).toBe(20);
  });

  test("écart : 50/jour → 9 min, 100/jour → 5 min", () => {
    expect(sendGapMs(50)).toBe(9 * 60_000);
    expect(sendGapMs(100)).toBe(5 * 60_000);
  });

  test("refus hors heures, plafond atteint ou envoi trop récent ; report sans erreur", () => {
    const now = at("2026-12-09T09:00:00Z");
    const ok = { cap: 50, sentToday: 3, lastSentAt: at("2026-12-09T08:40:00Z") };
    expect(mayEmailNow(now, ok)).toBe(true);
    expect(mayEmailNow(now, { ...ok, sentToday: 50 })).toBe(false);
    expect(mayEmailNow(now, { ...ok, lastSentAt: at("2026-12-09T08:55:00Z") })).toBe(false);
    expect(mayEmailNow(at("2026-12-12T09:00:00Z"), ok)).toBe(false);
  });
});

describe("planification", () => {
  const enrolled = at("2026-12-01T09:00:00Z");
  test("date d'inscription + délai cumulé de l'étape suivante", () => {
    expect(nextRunAt(enrolled, at("2026-12-01T09:00:00Z"), 0, 3).toISOString()).toBe(
      "2026-12-04T09:00:00.000Z",
    );
  });
  test("envoi en retard : l'écart entre étapes est gardé", () => {
    expect(nextRunAt(enrolled, at("2026-12-07T09:00:00Z"), 3, 5).toISOString()).toBe(
      "2026-12-09T09:00:00.000Z",
    );
  });
});

describe("lecture du fil", () => {
  test("réponse, réponse automatique, rebond", () => {
    expect(classifyIncoming(msg({ From: "Ana <a@p.test>", Subject: "Re: Question" }))).toBe(
      "reply",
    );
    expect(classifyIncoming(msg({ From: "a@p.test", "Auto-Submitted": "auto-replied" }))).toBe(
      "auto",
    );
    expect(classifyIncoming(msg({ From: "a@p.test", "X-Autoreply": "yes" }))).toBe("auto");
    expect(
      classifyIncoming(msg({ From: "a@p.test", Subject: "Réponse automatique : absent" })),
    ).toBe("auto");
    expect(classifyIncoming(msg({ From: "a@p.test", "Auto-Submitted": "no" }))).toBe("reply");
    expect(
      classifyIncoming(msg({ From: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>" })),
    ).toBe("bounce");
    expect(
      classifyIncoming(
        msg({ From: "x@y.test", "Content-Type": "multipart/report; report-type=delivery-status" }),
      ),
    ).toBe("bounce");
  });

  test("seuls les messages hors SENT comptent ; la réponse l'emporte sur le rebond", () => {
    const sent = msg({ "Message-ID": "<1@x>", References: "<0@x>", Subject: "Bonjour" }, ["SENT"]);
    expect(readThread([sent])).toEqual({
      verdict: "none",
      lastSent: { messageId: "<1@x>", references: "<0@x>", subject: "Bonjour" },
    });
    expect(readThread([sent, msg({ "Auto-Submitted": "auto-replied" })]).verdict).toBe("none");
    expect(readThread([sent, msg({ From: "mailer-daemon@x.test" })]).verdict).toBe("bounced");
    expect(
      readThread([sent, msg({ From: "mailer-daemon@x.test" }), msg({ From: "a@p.test" })]).verdict,
    ).toBe("replied");
    expect(replySubject("Re: RE: Bonjour")).toBe("Re: Bonjour");
  });
});

describe("lien de désinscription", () => {
  const secret = "s".repeat(32);
  const user = "11111111-2222-4333-8444-555555555555";
  const prospect = "66666666-7777-4888-9999-000000000000";

  test("aller-retour, sans identifiant lisible ni adresse dans le jeton", () => {
    const token = signUnsubscribeToken(secret, user, prospect);
    expect(token).toMatch(/^[\w-]{64}$/);
    expect(token).not.toContain(user.slice(0, 8));
    expect(verifyUnsubscribeToken(secret, token)).toEqual({ userId: user, prospectId: prospect });
  });

  test("jeton modifié, autre secret ou forme invalide : refusé", () => {
    const token = signUnsubscribeToken(secret, user, prospect);
    const flipped = (token[0] === "A" ? "B" : "A") + token.slice(1);
    expect(verifyUnsubscribeToken(secret, flipped)).toBeNull();
    expect(verifyUnsubscribeToken("t".repeat(32), token)).toBeNull();
    expect(verifyUnsubscribeToken(secret, "court")).toBeNull();
    expect(verifyUnsubscribeToken(secret, null)).toBeNull();
  });

  test("empreinte d'adresse normalisée", () => {
    expect(emailHash(" Ana@P.test ")).toBe(emailHash("ana@p.test"));
    expect(emailHash("ana@p.test")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("route de déclenchement", () => {
  const secret = "c".repeat(40);
  test("secret exigé, comparé en entier", () => {
    expect(isCronAuthorized(`Bearer ${secret}`, secret)).toBe(true);
    expect(isCronAuthorized(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isCronAuthorized(secret, secret)).toBe(false);
    expect(isCronAuthorized(null, secret)).toBe(false);
  });
  test("secret absent ou trop court : route fermée", () => {
    expect(isCronAuthorized("Bearer ", "")).toBe(false);
    expect(isCronAuthorized("Bearer court", "court")).toBe(false);
  });
});
