// src/server/crm/crm.schema.test.ts

import { describe, expect, test } from "vitest";

import {
  createDealSchema,
  createTaskSchema,
  updateDealSchema,
  updateTaskSchema,
} from "./crm.schema";

const id = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

describe("tâches", () => {
  test("valeurs par défaut", () => {
    expect(createTaskSchema.parse({ title: " Appeler ", type: "call" })).toEqual({
      title: "Appeler",
      type: "call",
      priority: "med",
      status: "todo",
      done: false,
    });
  });

  test.each([
    { title: "", type: "call" },
    { title: "x".repeat(201), type: "call" },
    { title: "a", type: "sms" },
    { title: "a", type: "call", description: "x".repeat(2001) },
    { title: "a", type: "call", tags: Array.from({ length: 21 }, (_, i) => `t${i}`) },
    {
      title: "a",
      type: "call",
      subtasks: Array.from({ length: 51 }, () => ({ id: "s", title: "s", done: false })),
    },
    { title: "a", type: "call", subtasks: [{ id: "s", title: "s", done: false, extra: 1 }] },
    { title: "a", type: "call", dueAt: "demain" },
    { title: "a", type: "call", prospectId: "pas-un-uuid" },
    { title: "a", type: "call", userId: id },
  ])("refuse %o", (input) => {
    expect(createTaskSchema.safeParse(input).success).toBe(false);
  });

  test("mise à jour : patch non vide, null accepté pour détacher", () => {
    expect(updateTaskSchema.safeParse({ id, patch: {} }).success).toBe(false);
    expect(updateTaskSchema.parse({ id, patch: { prospectId: null, dueAt: null } }).patch).toEqual({
      prospectId: null,
      dueAt: null,
    });
  });
});

describe("affaires", () => {
  test("valeurs par défaut et devise normalisée", () => {
    expect(createDealSchema.parse({ name: "Licence", currency: "EUR" })).toMatchObject({
      amount: 0,
      currency: "eur",
      stage: "qualified",
      probability: 0,
    });
  });

  test.each([
    { name: "" },
    { name: "a", amount: -1 },
    { name: "a", amount: 30_000_000 },
    { name: "a", probability: 101 },
    { name: "a", probability: 1.5 },
    { name: "a", stage: "open" },
    { name: "a", currency: "euro" },
    { name: "a", closeDate: "2027-13-01" },
    { name: "a", notes: "x".repeat(5001) },
  ])("refuse %o", (input) => {
    expect(createDealSchema.safeParse(input).success).toBe(false);
  });

  test("mise à jour : id obligatoire", () => {
    expect(updateDealSchema.safeParse({ patch: { stage: "won" } }).success).toBe(false);
    expect(updateDealSchema.parse({ id, patch: { stage: "won" } }).patch).toEqual({ stage: "won" });
  });
});
