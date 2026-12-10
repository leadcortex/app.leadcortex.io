// src/server/sequences/sequences.itest.ts
// Séquences : isolation entre deux utilisateurs, refus d'inscription, export
// et suppression de compte (base locale requise).

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../auth/session.server")>()),
  getCurrentUser: session.getCurrentUser,
}));
vi.mock("../http/web.server", () => ({ isSameOriginRequest: () => true }));
// Quota et abonnement testés ailleurs.
vi.mock("../security/create-quota.server", () => ({ assertCreateQuota: async () => {} }));

import { deleteUserAccount, exportUserData } from "../account/privacy.server";
import {
  prospects,
  sequenceEnrollments,
  sequenceSteps,
  sequences,
  userProfiles,
  users,
} from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  createSequenceForRequest,
  deleteSequenceForRequest,
  enrollProspectsForRequest,
  getSequenceForRequest,
  listEnrollmentsForRequest,
  listSequencesForRequest,
  parseCreateSequence,
  parseEnroll,
  parseUpdateSequence,
  previewStepForRequest,
  unenrollProspectsForRequest,
  updateSequenceForRequest,
} from "./sequences.server";

const userA = randomUUID();
const userB = randomUUID();
const complete = randomUUID();
const noCompany = randomUUID();
const noEmail = randomUUID();
const prospectOfB = randomUUID();

const requestAs = (userId: string) =>
  new Request("https://app.example.test/_serverFn/sequences", {
    method: "POST",
    headers: { "x-test-user": userId },
  });

const steps = [
  {
    type: "email",
    delayDays: 0,
    subject: "Question pour {{entreprise}}",
    body: "Bonjour {{prenom}},\n\n{{signature}}",
  },
  { type: "linkedin", delayDays: 3, body: "Bonjour {{prenom}}" },
];

beforeAll(async () => {
  session.getCurrentUser.mockImplementation(async (request: Request) => {
    const id = request.headers.get("x-test-user");
    return id ? { id } : null;
  });
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@seq.test` },
      { id: userB, email: `b-${userB}@seq.test` },
    ]);
  await withUser(userA, async (tx) => {
    await tx.insert(userProfiles).values({
      userId: userA,
      preferences: { messaging: { signature: "Paul" } },
    });
    await tx.insert(prospects).values([
      { id: complete, userId: userA, name: "Ana Lima", companyName: "Acme", email: "a@p.test" },
      { id: noCompany, userId: userA, name: "Léo", email: "l@p.test" },
      { id: noEmail, userId: userA, name: "Zoé", companyName: "Acme" },
    ]);
  });
  await withUser(userB, (tx) =>
    tx.insert(prospects).values({ id: prospectOfB, userId: userB, name: "Bob", email: "b@p.test" }),
  );
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB]));
});

describe("séquences", () => {
  let sequenceOfA = "";

  test("A crée une séquence avec ses étapes", async () => {
    const sequence = await createSequenceForRequest(
      requestAs(userA),
      parseCreateSequence({ name: "Relance", steps }),
    );
    expect(sequence).toMatchObject({ name: "Relance", status: "draft" });
    expect(sequence.steps.map((s) => [s.position, s.type])).toEqual([
      [0, "email"],
      [1, "linkedin"],
    ]);
    sequenceOfA = sequence.id;
  });

  test("A remplace ses étapes en bloc", async () => {
    const updated = await updateSequenceForRequest(
      requestAs(userA),
      parseUpdateSequence({ id: sequenceOfA, patch: { status: "active", steps: [steps[0]] } }),
    );
    expect(updated.status).toBe("active");
    expect(updated.steps).toHaveLength(1);
  });

  test("inscription : refus explicites, prospect complet inscrit", async () => {
    const result = await enrollProspectsForRequest(
      requestAs(userA),
      parseEnroll({
        sequenceId: sequenceOfA,
        prospectIds: [complete, noCompany, noEmail, prospectOfB],
      }),
    );
    expect(result.enrolled.map((e) => e.prospectId)).toEqual([complete]);
    expect(result.enrolled[0]).toMatchObject({ status: "active", currentStep: 0 });
    expect(result.enrolled[0]?.nextRunAt).not.toBeNull();
    const reasons = Object.fromEntries(result.refused.map((r) => [r.prospectId, r.reason]));
    expect(reasons[noCompany]).toContain("{{entreprise}}");
    expect(reasons[noEmail]).toBe("Pas d'adresse e-mail.");
    expect(reasons[prospectOfB]).toBe("Prospect introuvable.");

    const again = await enrollProspectsForRequest(
      requestAs(userA),
      parseEnroll({ sequenceId: sequenceOfA, prospectIds: [complete] }),
    );
    expect(again).toEqual({
      enrolled: [],
      refused: [{ prospectId: complete, reason: "Déjà inscrit à cette séquence." }],
    });
  });

  test("aperçu d'une étape rendue pour un prospect", async () => {
    const [step] = (await getSequenceForRequest(requestAs(userA), { id: sequenceOfA })).steps;
    expect(
      await previewStepForRequest(requestAs(userA), {
        sequenceId: sequenceOfA,
        stepId: step!.id,
        prospectId: complete,
      }),
    ).toEqual({ subject: "Question pour Acme", body: "Bonjour Ana,\n\nPaul" });
  });

  test("B ne voit, ne modifie, ne supprime ni n'utilise la séquence de A", async () => {
    expect(await listSequencesForRequest(requestAs(userB))).toEqual([]);
    expect(await listEnrollmentsForRequest(requestAs(userB), { id: sequenceOfA })).toEqual([]);
    await expect(getSequenceForRequest(requestAs(userB), { id: sequenceOfA })).rejects.toThrow(
      "Séquence introuvable.",
    );
    await expect(
      updateSequenceForRequest(
        requestAs(userB),
        parseUpdateSequence({ id: sequenceOfA, patch: { name: "Vol" } }),
      ),
    ).rejects.toThrow("Séquence introuvable.");
    await expect(deleteSequenceForRequest(requestAs(userB), { id: sequenceOfA })).rejects.toThrow(
      "Séquence introuvable.",
    );
    await expect(
      enrollProspectsForRequest(
        requestAs(userB),
        parseEnroll({ sequenceId: sequenceOfA, prospectIds: [prospectOfB] }),
      ),
    ).rejects.toThrow("Séquence introuvable.");
    expect(
      await unenrollProspectsForRequest(
        requestAs(userB),
        parseEnroll({ sequenceId: sequenceOfA, prospectIds: [complete] }),
      ),
    ).toEqual({ removed: [] });
    const [step] = (await getSequenceForRequest(requestAs(userA), { id: sequenceOfA })).steps;
    await expect(
      previewStepForRequest(requestAs(userB), {
        sequenceId: sequenceOfA,
        stepId: step!.id,
        prospectId: complete,
      }),
    ).rejects.toThrow("Étape ou prospect introuvable.");
  });

  test("clés composées : B ne peut pas rattacher une ligne à la séquence de A", async () => {
    await expect(
      withUser(userB, (tx) =>
        tx.insert(sequenceSteps).values({
          sequenceId: sequenceOfA,
          userId: userB,
          position: 5,
          type: "email",
          body: "x",
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withUser(userB, (tx) =>
        tx
          .insert(sequenceEnrollments)
          .values({ sequenceId: sequenceOfA, prospectId: prospectOfB, userId: userB }),
      ),
    ).rejects.toThrow();
  });

  test("RLS : même sans filtre applicatif, B ne lit rien de A", async () => {
    for (const table of [sequences, sequenceSteps, sequenceEnrollments]) {
      expect(await withUser(userB, (tx) => tx.select().from(table))).toEqual([]);
    }
  });

  test("export puis suppression du compte de A", async () => {
    const data = await exportUserData(userA);
    expect(data.sequences).toHaveLength(1);
    expect(data.sequenceSteps).toHaveLength(1);
    expect(data.sequenceEnrollments).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain(userB);

    await deleteUserAccount(userA);
    // lc_auth n'a aucun droit sur ces tables : lecture sous l'identité de A.
    for (const table of [sequences, sequenceSteps, sequenceEnrollments]) {
      expect(await withUser(userA, (tx) => tx.select().from(table))).toEqual([]);
    }
  });
});
