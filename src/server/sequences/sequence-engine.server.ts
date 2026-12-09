// src/server/sequences/sequence-engine.server.ts
// Moteur d'envoi des séquences, lancé toutes les 5 min par la route interne.
//
// Garantie : chaque étape e-mail part AU PLUS UNE FOIS. Avant l'appel à Gmail,
// une ligne sequence_sends (index unique inscription + étape) est validée en
// base, avec un bail de 15 min sur next_run_at. Un plantage entre cette ligne et
// la fin de l'envoi laisse l'inscription en erreur (« envoi incertain ») : on
// préfère un e-mail manquant à un doublon chez le prospect. Seuls les refus
// certains de Gmail (401, 403, 429 : la requête n'a pas été acceptée) sont retentés.

import { and, asc, count, eq, gte, inArray, isNull, lte, max, ne, or, sql } from "drizzle-orm";

import type { UserPreferences } from "../account/preferences.server";
import {
  mailAccounts,
  prospects,
  sequenceEnrollments,
  sequenceOptOuts,
  sequenceSends,
  sequenceSteps,
  sequences,
  tasks,
  userProfiles,
} from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { appUrl } from "../http/web.server";
import { GMAIL_SCOPE } from "../mail/gmail.server";
import { buildRawMessage, MailError, openGmail } from "../mail/gmail-mailbox.server";
import type { GmailMessage } from "../mail/gmail-mime.server";
import { consumeMailSendQuota } from "../mail/mail-send.server";
import {
  dailyCap,
  emailHash,
  mayEmailNow,
  nextBusinessTime,
  nextRunAt,
  parisDayStart,
  readThread,
  replySubject,
  signUnsubscribeToken,
  unsubscribeFooter,
  type ThreadVerdict,
} from "./sending-rules";
import { TemplateError, prospectTemplateValues, renderTemplate } from "./template";

const LEASE_MS = 15 * 60_000;
const RECHECK_MS = 60 * 60_000;
const STEPS_PER_USER = 25;
const CHECKS_PER_USER = 10;
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
const SAFE_FAILURES = new Set([401, 403, 429]);

export type SequenceMailer = {
  address: string;
  /** null : fil introuvable (supprimé dans Gmail). */
  getThread(threadId: string): Promise<GmailMessage[] | null>;
  send(raw: string, threadId?: string): Promise<{ id: string; threadId: string }>;
};

export type EngineDeps = {
  now(): Date;
  /** null : pas de Gmail connecté avec droit d'envoi. */
  openMailer(userId: string): Promise<SequenceMailer | null>;
  /** null si permis, sinon délai d'attente (limite 20/min de la boîte mail). */
  consumeSendQuota(userId: string): Promise<number | null>;
  publicUrl(): string;
  secret(): string;
};

export type RunSummary = {
  users: number;
  sent: number;
  tasks: number;
  finished: number;
  replied: number;
  errors: number;
};

export function unsubscribeSecret(): string {
  return process.env.BETTER_AUTH_SECRET || process.env.SESSION_SECRET || "";
}

/** Compte Gmail utilisé pour les séquences : le plus ancien connecté, toujours le même. */
async function defaultMailer(userId: string): Promise<SequenceMailer | null> {
  const [account] = await withUser(userId, (tx) =>
    tx
      .select({ id: mailAccounts.id })
      .from(mailAccounts)
      .where(
        and(
          eq(mailAccounts.userId, userId),
          eq(mailAccounts.provider, "gmail"),
          eq(mailAccounts.status, "connected"),
        ),
      )
      .orderBy(asc(mailAccounts.createdAt))
      .limit(1),
  );
  if (!account) return null;
  let gmail;
  try {
    gmail = await openGmail(userId, account.id);
  } catch (error) {
    if (error instanceof MailError) return null;
    throw error;
  }
  if (!gmail.canWrite) return null;
  return {
    address: gmail.address,
    async getThread(threadId) {
      if (!/^[\w-]{1,200}$/.test(threadId)) return null;
      const headers = [
        "From",
        "Subject",
        "Message-ID",
        "References",
        "Content-Type",
        "Auto-Submitted",
        "Precedence",
        "X-Autoreply",
        "X-Autorespond",
      ]
        .map((h) => `metadataHeaders=${h}`)
        .join("&");
      try {
        const thread = await gmail.call<{ messages?: GmailMessage[] }>(
          `/threads/${threadId}?format=metadata&${headers}`,
        );
        return thread.messages ?? [];
      } catch (error) {
        if (error instanceof MailError && error.status === 404) return null;
        throw error;
      }
    },
    async send(raw, threadId) {
      const sent = await gmail.call<{ id: string; threadId: string }>("/messages/send", {
        method: "POST",
        body: { raw, ...(threadId ? { threadId } : {}) },
      });
      return { id: String(sent.id).slice(0, 200), threadId: String(sent.threadId).slice(0, 200) };
    },
  };
}

export const defaultEngineDeps: EngineDeps = {
  now: () => new Date(),
  openMailer: defaultMailer,
  consumeSendQuota: (userId) => consumeMailSendQuota(userId),
  publicUrl: () => appUrl().origin,
  secret: unsubscribeSecret,
};

// ---------- Lecture ----------

async function sendCounters(tx: UserTransaction, userId: string, now: Date) {
  const live = and(
    eq(sequenceSends.userId, userId),
    inArray(sequenceSends.status, ["pending", "sent"]),
  );
  const [today] = await tx
    .select({ n: count() })
    .from(sequenceSends)
    .where(and(live, gte(sequenceSends.createdAt, parisDayStart(now))));
  const [last] = await tx
    .select({ at: max(sequenceSends.createdAt) })
    .from(sequenceSends)
    .where(live);
  const [profile] = await tx
    .select({ preferences: userProfiles.preferences })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId));
  const messaging = ((profile?.preferences ?? {}) as UserPreferences).messaging;
  return {
    sentToday: today?.n ?? 0,
    lastSentAt: last?.at ?? null,
    cap: dailyCap(messaging?.dailySendLimit),
    signature: messaging?.signature ?? null,
  };
}

async function pickDue(userId: string, now: Date, emailAllowed: boolean) {
  const e = sequenceEnrollments;
  const [row] = await withUser(userId, (tx) =>
    tx
      .select({
        id: e.id,
        currentStep: e.currentStep,
        threadId: e.gmailThreadId,
        type: sequenceSteps.type,
      })
      .from(e)
      .innerJoin(sequences, and(eq(sequences.id, e.sequenceId), eq(sequences.userId, userId)))
      .innerJoin(prospects, and(eq(prospects.id, e.prospectId), eq(prospects.userId, userId)))
      .leftJoin(
        sequenceSteps,
        and(
          eq(sequenceSteps.sequenceId, e.sequenceId),
          eq(sequenceSteps.userId, userId),
          eq(sequenceSteps.position, e.currentStep),
        ),
      )
      .where(
        and(
          eq(e.userId, userId),
          eq(e.status, "active"),
          eq(sequences.status, "active"),
          lte(e.nextRunAt, now),
          isNull(prospects.deletedAt),
          emailAllowed ? undefined : or(isNull(sequenceSteps.id), ne(sequenceSteps.type, "email")),
        ),
      )
      .orderBy(asc(e.nextRunAt))
      .limit(1),
  );
  return row;
}

// ---------- Écriture ----------

const ERRORS = {
  noEmail: "Adresse e-mail absente ou invalide.",
  uncertain:
    "Envoi interrompu : vérifiez dans Gmail (Envoyés) si le message est parti avant de réinscrire ce prospect.",
  failed: "Gmail a refusé l'envoi : vérifiez l'adresse du prospect.",
  bounced: "Adresse injoignable : le message est revenu (rebond).",
} as const;

async function stopEnrollment(
  userId: string,
  id: string,
  status: "replied" | "error" | "unsubscribed" | "finished",
  lastError: string | null,
  now: Date,
) {
  await withUser(userId, (tx) =>
    tx
      .update(sequenceEnrollments)
      .set({
        status,
        lastError: lastError?.slice(0, 500) ?? null,
        nextRunAt: null,
        replyCheckedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(sequenceEnrollments.id, id),
          eq(sequenceEnrollments.userId, userId),
          eq(sequenceEnrollments.status, "active"),
        ),
      ),
  );
}

async function applyVerdict(userId: string, id: string, verdict: ThreadVerdict, now: Date) {
  if (verdict.verdict === "replied") await stopEnrollment(userId, id, "replied", null, now);
  else if (verdict.verdict === "bounced") {
    await stopEnrollment(userId, id, "error", ERRORS.bounced, now);
  }
  return verdict.verdict !== "none";
}

type Claimed =
  | { kind: "skip" | "task" | "finished" | "stopped" }
  | {
      kind: "email";
      sendId: string;
      to: { name: string; address: string };
      prospectId: string;
      subject: string;
      body: string;
      enrolledAt: Date;
      delayDays: number;
      nextDelayDays: number | null;
      position: number;
    };

/** Verrouille l'inscription, traite une étape tâche ou réserve l'envoi d'une étape e-mail. */
async function claim(
  userId: string,
  enrollmentId: string,
  expectedStep: number,
  now: Date,
): Promise<Claimed> {
  return withUser(userId, async (tx): Promise<Claimed> => {
    const e = sequenceEnrollments;
    const [row] = await tx
      .select()
      .from(e)
      .where(
        and(
          eq(e.id, enrollmentId),
          eq(e.userId, userId),
          eq(e.status, "active"),
          eq(e.currentStep, expectedStep),
          lte(e.nextRunAt, now),
        ),
      )
      .for("update", { skipLocked: true });
    if (!row) return { kind: "skip" };

    const steps = await tx
      .select()
      .from(sequenceSteps)
      .where(and(eq(sequenceSteps.userId, userId), eq(sequenceSteps.sequenceId, row.sequenceId)))
      .orderBy(asc(sequenceSteps.position));
    const step = steps[row.currentStep];
    const next = steps[row.currentStep + 1];
    const stop = async (
      status: "error" | "unsubscribed" | "finished",
      lastError: string | null,
    ) => {
      await tx
        .update(e)
        .set({ status, lastError, nextRunAt: null, updatedAt: now })
        .where(and(eq(e.id, row.id), eq(e.userId, userId)));
    };
    if (!step) {
      await stop("finished", null);
      return { kind: "finished" };
    }

    const [person] = await tx
      .select({
        name: prospects.name,
        companyName: prospects.companyName,
        title: prospects.title,
        email: prospects.email,
      })
      .from(prospects)
      .where(and(eq(prospects.userId, userId), eq(prospects.id, row.prospectId)));
    const counters = await sendCounters(tx, userId, now);
    const values = prospectTemplateValues(person!, counters.signature);

    if (step.type !== "email") {
      let description = step.body;
      try {
        description = renderTemplate(step.body, values);
      } catch {
        // Une tâche reste utile avec le texte brut.
      }
      await tx.insert(tasks).values({
        userId,
        prospectId: row.prospectId,
        title:
          `${step.type === "call" ? "Appel" : "LinkedIn"} : ${person!.name || "prospect"}`.slice(
            0,
            200,
          ),
        type: step.type === "call" ? "call" : "linkedin",
        dueAt: now,
        description: description.slice(0, 2000),
      });
      await tx
        .update(e)
        .set({
          currentStep: row.currentStep + 1,
          status: next ? "active" : "finished",
          nextRunAt: next ? nextRunAt(row.createdAt, now, step.delayDays, next.delayDays) : null,
          updatedAt: now,
        })
        .where(and(eq(e.id, row.id), eq(e.userId, userId)));
      return { kind: "task" };
    }

    const address = person!.email?.trim() ?? "";
    if (!EMAIL.test(address) || address.length > 320) {
      await stop("error", ERRORS.noEmail);
      return { kind: "stopped" };
    }
    const [optOut] = await tx
      .select({ id: sequenceOptOuts.id })
      .from(sequenceOptOuts)
      .where(
        and(eq(sequenceOptOuts.userId, userId), eq(sequenceOptOuts.emailHash, emailHash(address))),
      );
    if (optOut) {
      await stop("unsubscribed", null);
      return { kind: "stopped" };
    }
    let subject: string;
    let body: string;
    try {
      subject = renderTemplate(step.subject ?? "", values);
      body = renderTemplate(step.body, values);
    } catch (error) {
      if (!(error instanceof TemplateError)) throw error;
      await stop("error", `Étape ${step.position + 1} : ${error.message}`);
      return { kind: "stopped" };
    }

    // Réservation : nouvelle ligne, ou reprise d'un refus certain de Gmail.
    let [reserved] = await tx
      .insert(sequenceSends)
      .values({ userId, enrollmentId: row.id, stepPosition: step.position, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: sequenceSends.id });
    if (!reserved) {
      [reserved] = await tx
        .update(sequenceSends)
        .set({ status: "pending", createdAt: now, updatedAt: now })
        .where(
          and(
            eq(sequenceSends.userId, userId),
            eq(sequenceSends.enrollmentId, row.id),
            eq(sequenceSends.stepPosition, step.position),
            eq(sequenceSends.status, "failed"),
            isNull(sequenceSends.gmailMessageId),
          ),
        )
        .returning({ id: sequenceSends.id });
    }
    if (!reserved) {
      await stop("error", ERRORS.uncertain);
      return { kind: "stopped" };
    }
    await tx
      .update(e)
      .set({ nextRunAt: new Date(now.getTime() + LEASE_MS), updatedAt: now })
      .where(and(eq(e.id, row.id), eq(e.userId, userId)));
    return {
      kind: "email",
      sendId: reserved.id,
      to: { name: person!.name.replace(/[\r\n]+/g, " ").slice(0, 200), address },
      prospectId: row.prospectId,
      subject,
      body,
      enrolledAt: row.createdAt,
      delayDays: step.delayDays,
      nextDelayDays: next?.delayDays ?? null,
      position: step.position,
    };
  });
}

async function finishSend(
  userId: string,
  enrollmentId: string,
  job: Extract<Claimed, { kind: "email" }>,
  sent: { id: string; threadId: string },
  now: Date,
) {
  await withUser(userId, async (tx) => {
    await tx
      .update(sequenceSends)
      .set({ status: "sent", gmailMessageId: sent.id, updatedAt: now })
      .where(and(eq(sequenceSends.id, job.sendId), eq(sequenceSends.userId, userId)));
    const more = job.nextDelayDays !== null;
    await tx
      .update(sequenceEnrollments)
      .set({
        currentStep: job.position + 1,
        status: more ? "active" : "finished",
        nextRunAt: more ? nextRunAt(job.enrolledAt, now, job.delayDays, job.nextDelayDays!) : null,
        lastSentAt: now,
        gmailThreadId: sent.threadId,
        lastError: null,
        replyCheckedAt: now,
        updatedAt: now,
      })
      .where(and(eq(sequenceEnrollments.id, enrollmentId), eq(sequenceEnrollments.userId, userId)));
    await tx
      .update(prospects)
      .set({ lastContactedAt: now })
      .where(and(eq(prospects.id, job.prospectId), eq(prospects.userId, userId)));
  });
}

async function failSend(
  userId: string,
  enrollmentId: string,
  sendId: string,
  safe: boolean,
  now: Date,
) {
  await withUser(userId, (tx) =>
    tx
      .update(sequenceSends)
      .set({ status: "failed", updatedAt: now })
      .where(and(eq(sequenceSends.id, sendId), eq(sequenceSends.userId, userId))),
  );
  // Refus certain : l'inscription reste active, la réservation sera reprise au prochain passage.
  if (!safe) await stopEnrollment(userId, enrollmentId, "error", ERRORS.failed, now);
}

// ---------- Boucle ----------

/** Un utilisateur : vérification des fils puis étapes dues. Exportée pour les tests. */
export async function runSequenceStepsForUser(
  userId: string,
  deps: EngineDeps,
  summary: RunSummary,
) {
  const now = deps.now();
  let mailer: SequenceMailer | null | undefined;
  const getMailer = async () =>
    mailer === undefined ? (mailer = await deps.openMailer(userId)) : mailer;

  // 1. Vérification périodique des fils : réponse ou rebond arrête la séquence.
  const toCheck = await withUser(userId, (tx) =>
    tx
      .select({ id: sequenceEnrollments.id, threadId: sequenceEnrollments.gmailThreadId })
      .from(sequenceEnrollments)
      .where(
        and(
          eq(sequenceEnrollments.userId, userId),
          eq(sequenceEnrollments.status, "active"),
          sql`${sequenceEnrollments.gmailThreadId} is not null`,
          or(
            isNull(sequenceEnrollments.replyCheckedAt),
            lte(sequenceEnrollments.replyCheckedAt, new Date(now.getTime() - RECHECK_MS)),
          ),
        ),
      )
      .orderBy(sql`${sequenceEnrollments.replyCheckedAt} asc nulls first`)
      .limit(CHECKS_PER_USER),
  );
  if (toCheck.length && (await getMailer())) {
    for (const item of toCheck) {
      const messages = await mailer!.getThread(item.threadId!);
      const verdict = readThread(messages ?? []);
      if (await applyVerdict(userId, item.id, verdict, now)) {
        summary[verdict.verdict === "replied" ? "replied" : "errors"]++;
      } else {
        await withUser(userId, (tx) =>
          tx
            .update(sequenceEnrollments)
            .set({ replyCheckedAt: now })
            .where(
              and(eq(sequenceEnrollments.id, item.id), eq(sequenceEnrollments.userId, userId)),
            ),
        );
      }
    }
  }

  // 2. Étapes dues : tâches à tout moment, e-mails selon plafond, espacement et heures ouvrées.
  const counters = await withUser(userId, (tx) => sendCounters(tx, userId, now));
  let emailAllowed = mayEmailNow(now, counters);
  for (let i = 0; i < STEPS_PER_USER; i++) {
    const due = await pickDue(userId, now, emailAllowed);
    if (!due) break;

    let verdict: ThreadVerdict = { verdict: "none", lastSent: null };
    let threadId = due.threadId ?? undefined;
    if (due.type === "email") {
      if (!(await getMailer())) {
        emailAllowed = false; // Gmail absent : les e-mails attendent, les tâches continuent.
        continue;
      }
      if (threadId) {
        const messages = await mailer!.getThread(threadId);
        if (messages === null) threadId = undefined;
        verdict = readThread(messages ?? []);
        if (await applyVerdict(userId, due.id, verdict, now)) {
          summary[verdict.verdict === "replied" ? "replied" : "errors"]++;
          continue;
        }
      }
      if ((await deps.consumeSendQuota(userId)) !== null) {
        emailAllowed = false;
        continue;
      }
    }

    const job = await claim(userId, due.id, due.currentStep, now);
    if (job.kind === "skip") break;
    if (job.kind === "task") summary.tasks++;
    if (job.kind === "finished") summary.finished++;
    if (job.kind === "stopped") summary.errors++;
    if (job.kind !== "email") continue;

    emailAllowed = false; // Un e-mail par utilisateur et par passage : les envois sont espacés.
    const url = `${deps.publicUrl()}/desinscription?t=${signUnsubscribeToken(deps.secret(), userId, job.prospectId)}`;
    const last = threadId ? verdict.lastSent : null;
    const raw = await buildRawMessage({
      from: mailer!.address,
      to: job.to,
      subject: (last ? replySubject(last.subject) : "") || job.subject.replace(/[\r\n]+/g, " "),
      text: job.body + unsubscribeFooter(url),
      inReplyTo: last?.messageId || undefined,
      references: [last?.references, last?.messageId].filter(Boolean).join(" ") || undefined,
      headers: {
        "List-Unsubscribe": `<${url}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    let sent: { id: string; threadId: string };
    try {
      sent = await mailer!.send(raw, threadId);
    } catch (error) {
      const safe = error instanceof MailError && SAFE_FAILURES.has(error.status);
      await failSend(userId, due.id, job.sendId, safe, now);
      summary.errors++;
      continue;
    }
    await finishSend(userId, due.id, job, sent, now);
    summary.sent++;
    if (job.nextDelayDays === null) summary.finished++;
  }
}

let running = false;

/** Traite les inscriptions dues de tous les utilisateurs. Un seul passage à la fois par processus. */
export async function runDueSequenceSteps(
  deps: EngineDeps = defaultEngineDeps,
  options: { maxUsers?: number; budgetMs?: number } = {},
): Promise<RunSummary | null> {
  if (running) return null;
  running = true;
  const started = Date.now();
  const summary: RunSummary = { users: 0, sent: 0, tasks: 0, finished: 0, replied: 0, errors: 0 };
  try {
    const rows = await getDatabase().execute<{ user_id: string }>(
      sql`select user_id from public.sequence_due_user_ids(${deps.now().toISOString()}::timestamptz, ${options.maxUsers ?? 200}) as user_id`,
    );
    for (const { user_id: userId } of rows) {
      if (Date.now() - started > (options.budgetMs ?? 4 * 60_000)) break;
      summary.users++;
      try {
        await runSequenceStepsForUser(userId, deps, summary);
      } catch (error) {
        summary.errors++;
        // Ni identifiant, ni adresse, ni texte dans le journal.
        console.error(
          "Séquences : échec du passage pour un utilisateur",
          error instanceof Error ? error.name : typeof error,
        );
      }
    }
    return summary;
  } finally {
    running = false;
  }
}

/** État de l'envoi pour l'écran d'une séquence. */
export async function sendStatusForUser(userId: string, sequenceId: string, now = new Date()) {
  return withUser(userId, async (tx) => {
    const counters = await sendCounters(tx, userId, now);
    const [next] = await tx
      .select({ at: sql<Date | null>`min(${sequenceEnrollments.nextRunAt})` })
      .from(sequenceEnrollments)
      .where(
        and(
          eq(sequenceEnrollments.userId, userId),
          eq(sequenceEnrollments.sequenceId, sequenceId),
          eq(sequenceEnrollments.status, "active"),
        ),
      );
    const [account] = await tx
      .select({ scopes: mailAccounts.scopes })
      .from(mailAccounts)
      .where(
        and(
          eq(mailAccounts.userId, userId),
          eq(mailAccounts.provider, "gmail"),
          eq(mailAccounts.status, "connected"),
        ),
      )
      .orderBy(asc(mailAccounts.createdAt))
      .limit(1);
    const nextAt = next?.at ? new Date(Math.max(new Date(next.at).getTime(), now.getTime())) : null;
    return {
      gmailConnected: !!account?.scopes.includes(GMAIL_SCOPE),
      sentToday: counters.sentToday,
      dailyCap: counters.cap,
      /** Prochain passage possible, ramené aux heures ouvrées. */
      nextSendAt: nextAt ? nextBusinessTime(nextAt).toISOString() : null,
    };
  });
}
