// src/server/sequences/sending-rules.ts
// Règles du moteur d'envoi, sans base ni réseau : heures ouvrées (Paris),
// plafond et espacement, planification, lecture d'un fil Gmail, lien de désinscription.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import type { GmailMessage } from "../mail/gmail-mime.server";

const ZONE = "Europe/Paris";
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export const DAILY_CAP_DEFAULT = 50;
export const DAILY_CAP_MAX = 100;
const OPEN_HOUR = 8;
const CLOSE_HOUR = 18;

const parisFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE,
  hourCycle: "h23",
  weekday: "short",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function paris(date: Date) {
  const p = Object.fromEntries(parisFormat.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    weekday: p.weekday as string,
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
  };
}

/** Lundi-vendredi, 8 h-18 h heure de Paris. */
export function isBusinessTime(date: Date): boolean {
  const p = paris(date);
  return !["Sat", "Sun"].includes(p.weekday) && p.hour >= OPEN_HOUR && p.hour < CLOSE_HOUR;
}

/** Premier instant ouvré à partir de date (pas de 15 min, juste pour l'affichage). */
export function nextBusinessTime(date: Date): Date {
  let t = date.getTime();
  for (let i = 0; i < 4 * 24 * 8 && !isBusinessTime(new Date(t)); i++) {
    t = Math.ceil((t + 1) / (15 * MINUTE_MS)) * 15 * MINUTE_MS;
  }
  return new Date(t);
}

/** Minuit (heure de Paris) du jour de date, pour compter les envois du jour. */
export function parisDayStart(date: Date): Date {
  const p = paris(date);
  const midnightUtc = Date.UTC(p.year, p.month - 1, p.day);
  // Décalage Paris-UTC à l'instant d (recalculé à minuit : les jours de changement d'heure).
  const offset = (d: Date) => {
    const q = paris(d);
    const local = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute);
    return local - Math.floor(d.getTime() / MINUTE_MS) * MINUTE_MS;
  };
  const guess = new Date(midnightUtc - offset(date));
  return new Date(midnightUtc - offset(guess));
}

export function dailyCap(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1
    ? Math.min(value, DAILY_CAP_MAX)
    : DAILY_CAP_DEFAULT;
}

/**
 * Écart minimal entre deux e-mails d'un même utilisateur : la journée ouvrée
 * (10 h) répartie sur le plafond, entre 1 et 10 min, moins 1 min de marge pour
 * un déclenchement toutes les 5 min légèrement irrégulier.
 */
export function sendGapMs(cap: number): number {
  const minutes = Math.min(10, Math.max(1, Math.floor(600 / cap)));
  return Math.max(0, minutes - 1) * MINUTE_MS;
}

export function mayEmailNow(
  now: Date,
  state: { cap: number; sentToday: number; lastSentAt: Date | null },
): boolean {
  return (
    isBusinessTime(now) &&
    state.sentToday < state.cap &&
    (!state.lastSentAt || now.getTime() - state.lastSentAt.getTime() >= sendGapMs(state.cap))
  );
}

/**
 * Prochaine étape : date d'inscription + délai cumulé de l'étape, mais jamais
 * plus tôt que l'écart prévu entre les deux étapes compté depuis maintenant
 * (un envoi retardé ne rapproche pas la relance suivante).
 */
export function nextRunAt(
  enrolledAt: Date,
  now: Date,
  currentDelayDays: number,
  nextDelayDays: number,
): Date {
  const planned = enrolledAt.getTime() + nextDelayDays * DAY_MS;
  const spaced = now.getTime() + Math.max(0, nextDelayDays - currentDelayDays) * DAY_MS;
  return new Date(Math.max(planned, spaced));
}

// ---------- Lecture d'un fil ----------

export type IncomingKind = "reply" | "auto" | "bounce";

const headerOf = (message: GmailMessage, name: string) =>
  message.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

const AUTO_SUBJECT =
  /^(?:automatic reply|auto[- ]?reply|out of (?:the )?office|r[ée]ponse automatique|absence|absent|abwesenheit|automatische antwort)\b/i;

/** Nature d'un message reçu dans le fil : vraie réponse, réponse automatique ou rebond. */
export function classifyIncoming(message: GmailMessage): IncomingKind {
  const from = headerOf(message, "From").toLowerCase();
  const contentType = headerOf(message, "Content-Type").toLowerCase();
  if (
    /mailer-daemon@|postmaster@/.test(from) ||
    (contentType.includes("multipart/report") && contentType.includes("delivery-status"))
  ) {
    return "bounce";
  }
  const autoSubmitted = headerOf(message, "Auto-Submitted").trim().toLowerCase();
  const precedence = headerOf(message, "Precedence").trim().toLowerCase();
  if (
    (autoSubmitted && autoSubmitted !== "no") ||
    headerOf(message, "X-Autoreply") ||
    headerOf(message, "X-Autorespond") ||
    ["auto_reply", "bulk", "junk", "list"].includes(precedence) ||
    AUTO_SUBJECT.test(headerOf(message, "Subject").replace(/^(?:re|tr|fwd?)\s*:\s*/i, ""))
  ) {
    return "auto";
  }
  return "reply";
}

export type ThreadVerdict = {
  verdict: "none" | "replied" | "bounced";
  /** Dernier message envoyé par l'utilisateur : pour In-Reply-To / References. */
  lastSent: { messageId: string; references: string; subject: string } | null;
};

/** Un message hors libellé SENT = reçu. Une réponse l'emporte sur un rebond. */
export function readThread(messages: GmailMessage[]): ThreadVerdict {
  let verdict: ThreadVerdict["verdict"] = "none";
  let lastSent: ThreadVerdict["lastSent"] = null;
  for (const message of messages) {
    if (message.labelIds?.includes("SENT")) {
      lastSent = {
        messageId: headerOf(message, "Message-ID"),
        references: headerOf(message, "References"),
        subject: headerOf(message, "Subject"),
      };
      continue;
    }
    if (message.labelIds?.includes("DRAFT")) continue;
    const kind = classifyIncoming(message);
    if (kind === "reply") verdict = "replied";
    else if (kind === "bounce" && verdict === "none") verdict = "bounced";
  }
  return { verdict, lastSent };
}

export function replySubject(subject: string): string {
  const clean = subject.replace(/^(?:\s*re\s*:\s*)+/i, "").trim();
  return clean ? `Re: ${clean}` : "";
}

// ---------- Désinscription ----------

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const uuidBytes = (id: string) => Buffer.from(id.replace(/-/g, ""), "hex");
const bytesUuid = (b: Buffer) =>
  b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

function unsubscribeKey(secret: string) {
  if (!secret || secret.length < 16) throw new Error("Secret de désinscription absent.");
  return createHmac("sha256", secret).update("sonavit-unsubscribe-v1").digest();
}

const mac = (secret: string, body: Buffer) =>
  createHmac("sha256", unsubscribeKey(secret)).update(body).digest().subarray(0, 16);

/** Jeton opaque (utilisateur + prospect + HMAC), sans adresse ni nom. */
export function signUnsubscribeToken(secret: string, userId: string, prospectId: string): string {
  if (!UUID.test(userId) || !UUID.test(prospectId)) throw new Error("Identifiant invalide.");
  const body = Buffer.concat([uuidBytes(userId), uuidBytes(prospectId)]);
  return Buffer.concat([body, mac(secret, body)]).toString("base64url");
}

export function verifyUnsubscribeToken(
  secret: string,
  token: unknown,
): { userId: string; prospectId: string } | null {
  if (typeof token !== "string" || !/^[\w-]{64}$/.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  if (raw.length !== 48) return null;
  const body = raw.subarray(0, 32);
  if (!timingSafeEqual(raw.subarray(32), mac(secret, body))) return null;
  return { userId: bytesUuid(body.subarray(0, 16)), prospectId: bytesUuid(body.subarray(16)) };
}

export function emailHash(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

export function unsubscribeFooter(url: string): string {
  return `\n\n--\nPour ne plus recevoir de messages de ma part, cliquez ici : ${url}`;
}
