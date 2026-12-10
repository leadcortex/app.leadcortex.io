// src/server/sequences/sequences.schema.test.ts

import { describe, expect, test } from "vitest";

import { fallbackSequence } from "./sequence-ai.server";
import {
  createSequenceSchema,
  enrollSchema,
  generatedToCreateInput,
  updateSequenceSchema,
} from "./sequences.schema";

const id = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const email = { type: "email", delayDays: 0, subject: "Bonjour", body: "Bonjour {{prenom}}" };

describe("séquences", () => {
  test("valeurs par défaut", () => {
    expect(createSequenceSchema.parse({ name: " Relance ", steps: [email] })).toEqual({
      name: "Relance",
      goal: "",
      status: "draft",
      steps: [email],
    });
  });

  test.each([
    { name: "", steps: [email] },
    { name: "a", steps: [] },
    { name: "a", steps: Array.from({ length: 13 }, () => email) },
    { name: "a", steps: [{ ...email, subject: "" }] },
    { name: "a", steps: [{ ...email, body: "Bonjour {{prénom}}" }] },
    { name: "a", steps: [{ ...email, body: "Bonjour {{prenom}" }] },
    { name: "a", steps: [{ ...email, delayDays: 400 }] },
    {
      name: "a",
      steps: [
        { ...email, delayDays: 5 },
        { ...email, delayDays: 3 },
      ],
    },
    { name: "a", steps: [{ ...email, type: "sms" }] },
    { name: "a", steps: [email], status: "sent" },
    { name: "a", steps: [email], userId: id },
  ])("refuse %o", (input) => {
    expect(createSequenceSchema.safeParse(input).success).toBe(false);
  });

  test("étape LinkedIn sans objet acceptée", () => {
    const steps = [email, { type: "linkedin", delayDays: 3, body: "Bonjour {{prenom}}" }];
    expect(createSequenceSchema.safeParse({ name: "a", steps }).success).toBe(true);
  });

  test("mise à jour : patch non vide", () => {
    expect(updateSequenceSchema.safeParse({ id, patch: {} }).success).toBe(false);
    expect(updateSequenceSchema.safeParse({ id, patch: { status: "active" } }).success).toBe(true);
  });

  test("inscription : 1 à 500 identifiants, dédoublonnés", () => {
    expect(enrollSchema.parse({ sequenceId: id, prospectIds: [id, id] }).prospectIds).toEqual([id]);
    expect(enrollSchema.safeParse({ sequenceId: id, prospectIds: [] }).success).toBe(false);
    expect(enrollSchema.safeParse({ sequenceId: id, prospectIds: ["x"] }).success).toBe(false);
  });

  test("la trame de secours se convertit en brouillon enregistrable", () => {
    const input = generatedToCreateInput(fallbackSequence({ prompt: "maintenance" }));
    expect(input.status).toBe("draft");
    expect(input.steps[0]).toMatchObject({ type: "email", delayDays: 0 });
    expect(input.steps.every((step) => step.body.length > 0)).toBe(true);
  });
});
