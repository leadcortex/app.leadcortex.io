// src/server/sequences/sequences.server.ts
// Séquences, étapes et inscriptions : session obligatoire, RLS via withUser,
// user_id filtré en plus dans chaque requête, création soumise au quota.
// L'envoi planifié (moteur) n'est pas ici : il lira next_run_at.

import { and, asc, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { z } from "zod";

import type { UserPreferences } from "../account/preferences.server";
import { getCurrentUser } from "../auth/session.server";
import {
  prospects,
  sequenceEnrollments,
  sequenceOptOuts,
  sequenceSteps,
  sequences,
  userProfiles,
} from "../db/auth-schema";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { assertCreateQuota } from "../security/create-quota.server";
import { sendStatusForUser } from "./sequence-engine.server";
import { emailHash } from "./sending-rules";
import { generateSequenceForRequest, type GenerateSequenceInput } from "./generate-sequence.server";
import type { SequenceResult } from "./sequence-ai.server";
import {
  ENROLLMENT_MAX,
  ENROLLMENT_STATUSES,
  SEQUENCE_MAX,
  createSequenceSchema,
  enrollSchema,
  generatedToCreateInput,
  previewStepSchema,
  sequenceIdSchema,
  updateSequenceSchema,
  type CreateSequenceInput,
  type EnrollInput,
  type EnrollResult,
  type EnrollmentRecord,
  type EnrollmentStatus,
  type PreviewStepInput,
  type SequenceId,
  type SequenceRecord,
  type SequenceStepRecord,
  type UpdateSequenceInput,
} from "./sequences.schema";
import {
  TemplateError,
  emailStepsProblem,
  prospectTemplateValues,
  renderTemplate,
} from "./template";

const NOT_FOUND = "Séquence introuvable.";
const DAY_MS = 86_400_000;

class SequenceNotFound extends Error {}
class SequencePublicError extends Error {}

function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Données invalides.");
  return result.data;
}

export const parseSequenceId = (data: unknown): SequenceId => parseOrRefuse(sequenceIdSchema, data);
export const parseCreateSequence = (data: unknown): CreateSequenceInput =>
  parseOrRefuse(createSequenceSchema, data);
export const parseUpdateSequence = (data: unknown): UpdateSequenceInput =>
  parseOrRefuse(updateSequenceSchema, data);
export const parseEnroll = (data: unknown): EnrollInput => parseOrRefuse(enrollSchema, data);
export const parsePreviewStep = (data: unknown): PreviewStepInput =>
  parseOrRefuse(previewStepSchema, data);

async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SequenceNotFound) throw new Error(NOT_FOUND);
    if (error instanceof SequencePublicError) throw new Error(error.message);
    const code =
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause
        ? String(error.cause.code)
        : "inconnu";
    // Clé étrangère composée : séquence ou prospect absent, ou d'un autre utilisateur.
    if (code === "23503") throw new Error("Séquence ou prospect introuvable.");
    const kind = error instanceof Error ? error.constructor.name : typeof error;
    // Ni données, ni message SQL dans le journal.
    console.error(`Séquences : échec (${kind}, code ${code}).`);
    throw new Error("L'opération a échoué.");
  }
}

function found<T>(row: T | undefined): T {
  if (!row) throw new SequenceNotFound(NOT_FOUND);
  return row;
}

const iso = (value: Date | null) => (value ? value.toISOString() : null);

async function loadSignature(tx: UserTransaction, userId: string) {
  const [row] = await tx
    .select({ preferences: userProfiles.preferences })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId));
  return ((row?.preferences ?? {}) as UserPreferences).messaging?.signature ?? null;
}

// ---------- Séquences ----------

async function selectSequences(
  tx: UserTransaction,
  userId: string,
  where?: SQL,
): Promise<SequenceRecord[]> {
  const rows = await tx
    .select()
    .from(sequences)
    .where(and(eq(sequences.userId, userId), where))
    .orderBy(desc(sequences.createdAt))
    .limit(SEQUENCE_MAX);
  const ids = rows.map((row) => row.id);
  if (!ids.length) return [];
  const steps = await tx
    .select()
    .from(sequenceSteps)
    .where(and(eq(sequenceSteps.userId, userId), inArray(sequenceSteps.sequenceId, ids)))
    .orderBy(asc(sequenceSteps.position));
  const counts = await tx
    .select({
      sequenceId: sequenceEnrollments.sequenceId,
      status: sequenceEnrollments.status,
      n: count(),
    })
    .from(sequenceEnrollments)
    .where(
      and(eq(sequenceEnrollments.userId, userId), inArray(sequenceEnrollments.sequenceId, ids)),
    )
    .groupBy(sequenceEnrollments.sequenceId, sequenceEnrollments.status);

  return rows.map((row) => {
    const stats = Object.fromEntries(ENROLLMENT_STATUSES.map((s) => [s, 0])) as Record<
      EnrollmentStatus,
      number
    >;
    for (const c of counts) {
      if (c.sequenceId === row.id) stats[c.status as EnrollmentStatus] = c.n;
    }
    return {
      id: row.id,
      name: row.name,
      goal: row.goal ?? "",
      status: row.status as SequenceRecord["status"],
      steps: steps
        .filter((step) => step.sequenceId === row.id)
        .map((step): SequenceStepRecord => ({
          id: step.id,
          position: step.position,
          type: step.type as SequenceStepRecord["type"],
          delayDays: step.delayDays,
          subject: step.subject ?? "",
          body: step.body,
        })),
      stats,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

async function insertSteps(
  tx: UserTransaction,
  userId: string,
  sequenceId: string,
  steps: CreateSequenceInput["steps"],
) {
  await tx.insert(sequenceSteps).values(
    steps.map((step, position) => ({
      sequenceId,
      userId,
      position,
      type: step.type,
      delayDays: step.delayDays,
      subject: step.subject || null,
      body: step.body,
    })),
  );
}

export async function listSequencesForRequest(request: Request): Promise<SequenceRecord[]> {
  const user = await requireUser(request, false);
  return guarded(() => withUser(user.id, (tx) => selectSequences(tx, user.id)));
}

export async function getSequenceForRequest(
  request: Request,
  data: SequenceId,
): Promise<SequenceRecord> {
  const user = await requireUser(request, false);
  return guarded(() =>
    withUser(user.id, async (tx) =>
      found((await selectSequences(tx, user.id, eq(sequences.id, data.id)))[0]),
    ),
  );
}

export async function createSequenceForRequest(
  request: Request,
  data: CreateSequenceInput,
): Promise<SequenceRecord> {
  const user = await requireUser(request, true);
  await assertCreateQuota("sequences", user.id);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [total] = await tx
        .select({ n: count() })
        .from(sequences)
        .where(eq(sequences.userId, user.id));
      if ((total?.n ?? 0) >= SEQUENCE_MAX) {
        throw new SequencePublicError(`Limite de ${SEQUENCE_MAX} séquences atteinte.`);
      }
      const [row] = await tx
        .insert(sequences)
        .values({ userId: user.id, name: data.name, goal: data.goal || null, status: data.status })
        .returning({ id: sequences.id });
      const id = found(row).id;
      await insertSteps(tx, user.id, id, data.steps);
      return found((await selectSequences(tx, user.id, eq(sequences.id, id)))[0]);
    }),
  );
}

/** Étapes fournies : remplacées en bloc dans la même transaction. */
export async function updateSequenceForRequest(
  request: Request,
  data: UpdateSequenceInput,
): Promise<SequenceRecord> {
  const user = await requireUser(request, true);
  const { steps, goal, ...rest } = data.patch;
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [row] = await tx
        .update(sequences)
        .set({
          ...rest,
          goal: goal === undefined ? undefined : goal || null,
          updatedAt: new Date(),
        })
        .where(and(eq(sequences.userId, user.id), eq(sequences.id, data.id)))
        .returning({ id: sequences.id });
      found(row);
      if (steps) {
        await tx
          .delete(sequenceSteps)
          .where(and(eq(sequenceSteps.userId, user.id), eq(sequenceSteps.sequenceId, data.id)));
        await insertSteps(tx, user.id, data.id, steps);
      }
      return found((await selectSequences(tx, user.id, eq(sequences.id, data.id)))[0]);
    }),
  );
}

export async function deleteSequenceForRequest(
  request: Request,
  data: SequenceId,
): Promise<SequenceId> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const [row] = await withUser(user.id, (tx) =>
      tx
        .delete(sequences)
        .where(and(eq(sequences.userId, user.id), eq(sequences.id, data.id)))
        .returning({ id: sequences.id }),
    );
    return found(row);
  });
}

/** Génère avec l'IA (quota IA) puis enregistre le résultat en brouillon (quota création). */
export async function generateAndSaveSequenceForRequest(
  request: Request,
  data: GenerateSequenceInput,
): Promise<Omit<SequenceResult, "sequence"> & { sequence: SequenceRecord }> {
  const result = await generateSequenceForRequest(request, data);
  let input: CreateSequenceInput;
  try {
    input = generatedToCreateInput(result.sequence);
  } catch {
    throw new Error("La séquence générée n'a pas pu être enregistrée.");
  }
  return { ...result, sequence: await createSequenceForRequest(request, input) };
}

// ---------- Inscriptions ----------

async function selectEnrollments(
  tx: UserTransaction,
  userId: string,
  where: SQL | undefined,
): Promise<EnrollmentRecord[]> {
  const rows = await tx
    .select({
      enrollment: sequenceEnrollments,
      prospectName: prospects.name,
      company: prospects.companyName,
    })
    .from(sequenceEnrollments)
    .innerJoin(
      prospects,
      and(eq(prospects.id, sequenceEnrollments.prospectId), eq(prospects.userId, userId)),
    )
    .where(and(eq(sequenceEnrollments.userId, userId), where))
    .orderBy(desc(sequenceEnrollments.createdAt))
    .limit(ENROLLMENT_MAX);
  return rows.map(({ enrollment: e, prospectName, company }) => ({
    id: e.id,
    sequenceId: e.sequenceId,
    prospectId: e.prospectId,
    prospectName,
    company: company ?? "",
    status: e.status as EnrollmentStatus,
    currentStep: e.currentStep,
    nextRunAt: iso(e.nextRunAt),
    lastSentAt: iso(e.lastSentAt),
    lastError: e.lastError ?? "",
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  }));
}

export async function listEnrollmentsForRequest(
  request: Request,
  data: SequenceId,
): Promise<EnrollmentRecord[]> {
  const user = await requireUser(request, false);
  return guarded(() =>
    withUser(user.id, (tx) =>
      selectEnrollments(tx, user.id, eq(sequenceEnrollments.sequenceId, data.id)),
    ),
  );
}

/**
 * Inscrit les prospects valides ; chaque refus est renvoyé avec sa raison
 * (introuvable, déjà inscrit, sans e-mail, variable non remplissable).
 */
export async function enrollProspectsForRequest(
  request: Request,
  data: EnrollInput,
): Promise<EnrollResult> {
  const user = await requireUser(request, true);
  await assertCreateQuota("inscriptions-sequences", user.id);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [sequence] = await tx
        .select({ status: sequences.status })
        .from(sequences)
        .where(and(eq(sequences.userId, user.id), eq(sequences.id, data.sequenceId)));
      if (found(sequence).status === "archived") {
        throw new SequencePublicError("Séquence archivée : réactivez-la avant d'inscrire.");
      }
      const steps = await tx
        .select()
        .from(sequenceSteps)
        .where(
          and(eq(sequenceSteps.userId, user.id), eq(sequenceSteps.sequenceId, data.sequenceId)),
        )
        .orderBy(asc(sequenceSteps.position));
      const [total] = await tx
        .select({ n: count() })
        .from(sequenceEnrollments)
        .where(eq(sequenceEnrollments.userId, user.id));
      if ((total?.n ?? 0) + data.prospectIds.length > ENROLLMENT_MAX) {
        throw new SequencePublicError(`Limite de ${ENROLLMENT_MAX} inscriptions atteinte.`);
      }

      const people = await tx
        .select({
          id: prospects.id,
          name: prospects.name,
          companyName: prospects.companyName,
          title: prospects.title,
          email: prospects.email,
        })
        .from(prospects)
        .where(
          and(
            eq(prospects.userId, user.id),
            inArray(prospects.id, data.prospectIds),
            isNull(prospects.deletedAt),
          ),
        );
      const already = new Set(
        (
          await tx
            .select({ prospectId: sequenceEnrollments.prospectId })
            .from(sequenceEnrollments)
            .where(
              and(
                eq(sequenceEnrollments.userId, user.id),
                eq(sequenceEnrollments.sequenceId, data.sequenceId),
                inArray(sequenceEnrollments.prospectId, data.prospectIds),
              ),
            )
        ).map((row) => row.prospectId),
      );
      const hashes = people.flatMap((p) => (p.email?.trim() ? [emailHash(p.email)] : []));
      const optedOut = new Set(
        hashes.length
          ? (
              await tx
                .select({ hash: sequenceOptOuts.emailHash })
                .from(sequenceOptOuts)
                .where(
                  and(
                    eq(sequenceOptOuts.userId, user.id),
                    inArray(sequenceOptOuts.emailHash, hashes),
                  ),
                )
            ).map((row) => row.hash)
          : [],
      );
      const signature = await loadSignature(tx, user.id);
      const hasEmail = steps.some((step) => step.type === "email");
      const byId = new Map(people.map((p) => [p.id, p]));

      const refused: EnrollResult["refused"] = [];
      const accepted: string[] = [];
      for (const prospectId of data.prospectIds) {
        const person = byId.get(prospectId);
        const reason = !person
          ? "Prospect introuvable."
          : already.has(prospectId)
            ? "Déjà inscrit à cette séquence."
            : hasEmail && !person.email?.trim()
              ? "Pas d'adresse e-mail."
              : person.email?.trim() && optedOut.has(emailHash(person.email))
                ? "S'est désinscrit de vos envois."
                : emailStepsProblem(steps, prospectTemplateValues(person, signature));
        if (reason) refused.push({ prospectId, reason });
        else accepted.push(prospectId);
      }
      if (!accepted.length) return { enrolled: [], refused };

      const firstRun = new Date(Date.now() + (steps[0]?.delayDays ?? 0) * DAY_MS);
      const inserted = await tx
        .insert(sequenceEnrollments)
        .values(
          accepted.map((prospectId) => ({
            sequenceId: data.sequenceId,
            prospectId,
            userId: user.id,
            nextRunAt: firstRun,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: sequenceEnrollments.id, prospectId: sequenceEnrollments.prospectId });
      const done = new Set(inserted.map((row) => row.prospectId));
      for (const prospectId of accepted) {
        if (!done.has(prospectId)) {
          refused.push({ prospectId, reason: "Déjà inscrit à cette séquence." });
        }
      }
      const enrolled = inserted.length
        ? await selectEnrollments(
            tx,
            user.id,
            inArray(
              sequenceEnrollments.id,
              inserted.map((row) => row.id),
            ),
          )
        : [];
      return { enrolled, refused };
    }),
  );
}

export async function unenrollProspectsForRequest(
  request: Request,
  data: EnrollInput,
): Promise<{ removed: string[] }> {
  const user = await requireUser(request, true);
  return guarded(async () => {
    const rows = await withUser(user.id, (tx) =>
      tx
        .delete(sequenceEnrollments)
        .where(
          and(
            eq(sequenceEnrollments.userId, user.id),
            eq(sequenceEnrollments.sequenceId, data.sequenceId),
            inArray(sequenceEnrollments.prospectId, data.prospectIds),
          ),
        )
        .returning({ prospectId: sequenceEnrollments.prospectId }),
    );
    return { removed: rows.map((row) => row.prospectId) };
  });
}

/** Texte d'une étape tel qu'il partirait pour ce prospect. */
export async function previewStepForRequest(
  request: Request,
  data: PreviewStepInput,
): Promise<{ subject: string; body: string }> {
  const user = await requireUser(request, false);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      const [step] = await tx
        .select({
          type: sequenceSteps.type,
          subject: sequenceSteps.subject,
          body: sequenceSteps.body,
        })
        .from(sequenceSteps)
        .where(
          and(
            eq(sequenceSteps.userId, user.id),
            eq(sequenceSteps.sequenceId, data.sequenceId),
            eq(sequenceSteps.id, data.stepId),
          ),
        );
      const [person] = await tx
        .select({
          name: prospects.name,
          companyName: prospects.companyName,
          title: prospects.title,
        })
        .from(prospects)
        .where(
          and(
            eq(prospects.userId, user.id),
            eq(prospects.id, data.prospectId),
            isNull(prospects.deletedAt),
          ),
        );
      if (!step || !person) throw new SequencePublicError("Étape ou prospect introuvable.");
      const values = prospectTemplateValues(person, await loadSignature(tx, user.id));
      try {
        return {
          subject: step.type === "email" ? renderTemplate(step.subject ?? "", values) : "",
          body: renderTemplate(step.body, values),
        };
      } catch (error) {
        if (error instanceof TemplateError) throw new SequencePublicError(error.message);
        throw error;
      }
    }),
  );
}

/** Envoyés aujourd'hui, plafond, prochain envoi, Gmail prêt ou non. */
export async function sendStatusForRequest(request: Request, data: SequenceId) {
  const user = await requireUser(request, false);
  return guarded(() => sendStatusForUser(user.id, data.id));
}
