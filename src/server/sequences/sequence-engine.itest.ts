// src/server/sequences/sequence-engine.itest.ts
// Moteur d'envoi avec un Gmail simulé (aucun envoi réel) : au plus une fois,
// verrou entre passages simultanés, arrêt sur réponse, tâches, désinscription,
// RLS de la liste d'opposition (base locale requise).

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, test } from "vitest";

import {
  prospects,
  sequenceEnrollments,
  sequenceOptOuts,
  sequenceSends,
  sequenceSteps,
  sequences,
  tasks,
  users,
} from "../db/auth-schema";
import { getAuthDatabase, getDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import type { GmailMessage } from "../mail/gmail-mime.server";
import {
  runSequenceStepsForUser,
  type EngineDeps,
  type RunSummary,
  type SequenceMailer,
} from "./sequence-engine.server";
import { emailHash } from "./sending-rules";
import { unsubscribeProspect } from "./unsubscribe.server";

const NOW = new Date("2026-12-09T09:00:00Z"); // mercredi 10 h à Paris
const created: string[] = [];

afterAll(async () => {
  if (created.length) await getAuthDatabase().delete(users).where(inArray(users.id, created));
});

const blank = (): RunSummary => ({
  users: 0,
  sent: 0,
  tasks: 0,
  finished: 0,
  replied: 0,
  errors: 0,
});

function fakeGmail(thread: GmailMessage[] | null = []) {
  const sent: Array<{ raw: string; threadId?: string }> = [];
  const mailer: SequenceMailer & { sent: typeof sent; fail?: Error } = {
    address: "moi@exp.test",
    sent,
    async getThread() {
      return thread;
    },
    async send(raw, threadId) {
      if (mailer.fail) throw mailer.fail;
      await new Promise((resolve) => setTimeout(resolve, 30));
      sent.push({ raw, threadId });
      return { id: `msg-${sent.length}`, threadId: threadId ?? "thread-1" };
    },
  };
  return mailer;
}

const deps = (mailer: SequenceMailer | null, now = NOW): EngineDeps => ({
  now: () => now,
  openMailer: async () => mailer,
  consumeSendQuota: async () => null,
  publicUrl: () => "https://app.example.test",
  secret: () => "secret-de-test-assez-long-0123456789",
});

const decode = (raw: string) => Buffer.from(raw, "base64url").toString("utf8");

/** Utilisateur, séquence active (e-mail J0, LinkedIn J2, e-mail J4) et un prospect inscrit, dû. */
async function setup(patch: Partial<typeof sequenceEnrollments.$inferInsert> = {}) {
  const userId = randomUUID();
  created.push(userId);
  await getAuthDatabase()
    .insert(users)
    .values({ id: userId, email: `u-${userId}@engine.test` });
  const ids = { userId, sequenceId: randomUUID(), prospectId: randomUUID(), enrollmentId: "" };
  await withUser(userId, async (tx) => {
    await tx.insert(sequences).values({ id: ids.sequenceId, userId, name: "S", status: "active" });
    await tx.insert(sequenceSteps).values([
      {
        sequenceId: ids.sequenceId,
        userId,
        position: 0,
        type: "email",
        delayDays: 0,
        subject: "Question pour {{entreprise}}",
        body: "Bonjour {{prenom}}",
      },
      {
        sequenceId: ids.sequenceId,
        userId,
        position: 1,
        type: "linkedin",
        delayDays: 2,
        body: "Salut {{prenom}}",
      },
      {
        sequenceId: ids.sequenceId,
        userId,
        position: 2,
        type: "email",
        delayDays: 4,
        subject: "",
        body: "Je me permets de relancer, {{prenom}}.",
      },
    ]);
    await tx.insert(prospects).values({
      id: ids.prospectId,
      userId,
      name: "Ana Lima",
      companyName: "Acme",
      email: "ana@p.test",
    });
    const [row] = await tx
      .insert(sequenceEnrollments)
      .values({
        sequenceId: ids.sequenceId,
        prospectId: ids.prospectId,
        userId,
        createdAt: new Date(NOW.getTime() - 60_000),
        nextRunAt: new Date(NOW.getTime() - 60_000),
        ...patch,
      })
      .returning({ id: sequenceEnrollments.id });
    ids.enrollmentId = row!.id;
  });
  return ids;
}

const enrollment = (userId: string, id: string) =>
  withUser(userId, async (tx) => {
    const [row] = await tx.select().from(sequenceEnrollments).where(eq(sequenceEnrollments.id, id));
    return row!;
  });

describe("moteur d'envoi", () => {
  test("le propriétaire voit l'utilisateur dû via la fonction SQL, lc_app ne lit rien d'autre", async () => {
    const { userId } = await setup();
    const rows = await getDatabase().execute<{ user_id: string }>(
      sql`select user_id from public.sequence_due_user_ids(${NOW.toISOString()}::timestamptz, 500) as user_id`,
    );
    expect(rows.map((r) => r.user_id)).toContain(userId);
    // Sans app.user_id, la RLS ne laisse voir aucune inscription.
    const direct = await getDatabase().transaction((tx) =>
      tx.select({ id: sequenceEnrollments.id }).from(sequenceEnrollments),
    );
    expect(direct).toEqual([]);
  });

  test("premier e-mail : rendu, lien de désinscription, en-têtes, étape suivante planifiée", async () => {
    const { userId, enrollmentId } = await setup();
    const gmail = fakeGmail();
    const summary = blank();
    await runSequenceStepsForUser(userId, deps(gmail), summary);

    expect(summary.sent).toBe(1);
    const mime = decode(gmail.sent[0]!.raw);
    expect(mime).toContain("Subject: Question pour Acme");
    expect(mime).toContain("Bonjour Ana");
    const head = mime.split("\r\n\r\n")[0]!.replace(/\r\n[ \t]+/g, " ");
    expect(head).toMatch(
      /List-Unsubscribe: <https:\/\/app\.example\.test\/desinscription\?t=[\w-]{64}>/,
    );
    expect(mime).toContain("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
    expect(mime).not.toContain("ana@p.test?"); // aucune adresse dans le lien

    const row = await enrollment(userId, enrollmentId);
    expect(row).toMatchObject({ status: "active", currentStep: 1, gmailThreadId: "thread-1" });
    expect(row.nextRunAt?.toISOString()).toBe(
      new Date(NOW.getTime() + 2 * 86_400_000).toISOString(),
    );
  });

  test("deux passages simultanés : un seul e-mail (verrou + réservation unique)", async () => {
    const { userId } = await setup();
    const gmail = fakeGmail();
    await Promise.all([
      runSequenceStepsForUser(userId, deps(gmail), blank()),
      runSequenceStepsForUser(userId, deps(gmail), blank()),
      runSequenceStepsForUser(userId, deps(gmail), blank()),
    ]);
    expect(gmail.sent).toHaveLength(1);
  });

  test("plantage après réservation : jamais renvoyé, inscription en erreur", async () => {
    const { userId, enrollmentId } = await setup();
    // Réservation laissée par un passage interrompu, bail expiré.
    await withUser(userId, (tx) =>
      tx.insert(sequenceSends).values({
        userId,
        enrollmentId,
        stepPosition: 0,
        createdAt: new Date(NOW.getTime() - 3_600_000),
      }),
    );
    const gmail = fakeGmail();
    await runSequenceStepsForUser(userId, deps(gmail), blank());
    expect(gmail.sent).toHaveLength(0);
    const row = await enrollment(userId, enrollmentId);
    expect(row.status).toBe("error");
    expect(row.lastError).toMatch(/Envoi interrompu/);
  });

  test("échec incertain de Gmail : pas de nouvelle tentative", async () => {
    const { userId, enrollmentId } = await setup();
    const gmail = fakeGmail();
    gmail.fail = new Error("délai dépassé");
    await runSequenceStepsForUser(userId, deps(gmail), blank());
    gmail.fail = undefined;
    await runSequenceStepsForUser(
      userId,
      deps(gmail, new Date(NOW.getTime() + 3_600_000)),
      blank(),
    );
    expect(gmail.sent).toHaveLength(0);
    expect((await enrollment(userId, enrollmentId)).status).toBe("error");
  });

  test("étape LinkedIn : tâche créée, étape suivante planifiée", async () => {
    const { userId, enrollmentId, prospectId } = await setup({
      currentStep: 1,
      gmailThreadId: "thread-1",
    });
    const summary = blank();
    await runSequenceStepsForUser(userId, deps(fakeGmail()), summary);
    expect(summary.tasks).toBe(1);
    const list = await withUser(userId, (tx) =>
      tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, userId), eq(tasks.prospectId, prospectId))),
    );
    expect(list).toMatchObject([
      { type: "linkedin", title: "LinkedIn : Ana Lima", description: "Salut Ana" },
    ]);
    expect((await enrollment(userId, enrollmentId)).currentStep).toBe(2);
  });

  test("relance dans le même fil, réponse automatique ignorée", async () => {
    const sentMsg: GmailMessage = {
      id: "m1",
      threadId: "thread-1",
      labelIds: ["SENT"],
      payload: {
        headers: [
          { name: "Message-ID", value: "<m1@mail.gmail.com>" },
          { name: "Subject", value: "Question pour Acme" },
        ],
      },
    };
    const ooo: GmailMessage = {
      id: "m2",
      threadId: "thread-1",
      labelIds: ["INBOX"],
      payload: {
        headers: [
          { name: "From", value: "ana@p.test" },
          { name: "Auto-Submitted", value: "auto-replied" },
        ],
      },
    };
    const { userId, enrollmentId } = await setup({ currentStep: 2, gmailThreadId: "thread-1" });
    const gmail = fakeGmail([sentMsg, ooo]);
    await runSequenceStepsForUser(userId, deps(gmail), blank());
    expect(gmail.sent).toHaveLength(1);
    expect(gmail.sent[0]!.threadId).toBe("thread-1");
    const mime = decode(gmail.sent[0]!.raw);
    expect(mime).toContain("In-Reply-To: <m1@mail.gmail.com>");
    expect(mime).toContain("Subject: Re: Question pour Acme");
    expect(await enrollment(userId, enrollmentId)).toMatchObject({
      status: "finished",
      nextRunAt: null,
    });
  });

  test("le prospect a répondu : plus aucun envoi", async () => {
    const reply: GmailMessage = {
      id: "m2",
      threadId: "thread-1",
      labelIds: ["INBOX"],
      payload: { headers: [{ name: "From", value: "Ana <ana@p.test>" }] },
    };
    const { userId, enrollmentId } = await setup({ currentStep: 2, gmailThreadId: "thread-1" });
    const gmail = fakeGmail([reply]);
    await runSequenceStepsForUser(userId, deps(gmail), blank());
    expect(gmail.sent).toHaveLength(0);
    expect((await enrollment(userId, enrollmentId)).status).toBe("replied");
  });

  test("hors heures ouvrées : rien ne part, rien n'est en erreur", async () => {
    const { userId, enrollmentId } = await setup();
    const gmail = fakeGmail();
    await runSequenceStepsForUser(userId, deps(gmail, new Date("2026-12-12T10:00:00Z")), blank());
    expect(gmail.sent).toHaveLength(0);
    expect(await enrollment(userId, enrollmentId)).toMatchObject({
      status: "active",
      currentStep: 0,
    });
  });

  test("désinscription : inscriptions arrêtées, opposition notée, envoi bloqué", async () => {
    const { userId, enrollmentId, prospectId } = await setup();
    await unsubscribeProspect(userId, prospectId);
    expect((await enrollment(userId, enrollmentId)).status).toBe("unsubscribed");
    const optOuts = await withUser(userId, (tx) => tx.select().from(sequenceOptOuts));
    expect(optOuts).toMatchObject([{ userId, emailHash: emailHash("ana@p.test") }]);

    // RLS : un autre utilisateur ne voit pas cette liste et ne peut pas y écrire pour autrui.
    const other = await setup();
    expect(await withUser(other.userId, (tx) => tx.select().from(sequenceOptOuts))).toEqual([]);
    await expect(
      withUser(other.userId, (tx) =>
        tx.insert(sequenceOptOuts).values({ userId, emailHash: emailHash("x@p.test") }),
      ),
    ).rejects.toThrow();
    // Pas d'effacement possible depuis l'application.
    await expect(
      withUser(userId, (tx) =>
        tx.delete(sequenceOptOuts).where(eq(sequenceOptOuts.userId, userId)),
      ),
    ).rejects.toThrow();

    // Même adresse dans une autre inscription active : refusée à l'envoi.
    await withUser(userId, (tx) =>
      tx
        .update(sequenceEnrollments)
        .set({ status: "active", nextRunAt: new Date(NOW.getTime() - 1000) })
        .where(eq(sequenceEnrollments.id, enrollmentId)),
    );
    const gmail = fakeGmail();
    await runSequenceStepsForUser(userId, deps(gmail), blank());
    expect(gmail.sent).toHaveLength(0);
    expect((await enrollment(userId, enrollmentId)).status).toBe("unsubscribed");
  });
});
