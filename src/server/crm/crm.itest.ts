// src/server/crm/crm.itest.ts
// Isolation des tâches et affaires entre deux utilisateurs (base locale requise).

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", () => ({ getCurrentUser: session.getCurrentUser }));
vi.mock("../http/web.server", () => ({ isSameOriginRequest: () => true }));
// Quota et abonnement testés ailleurs.
vi.mock("../security/create-quota.server", () => ({ assertCreateQuota: async () => {} }));

import { companies, deals, prospects, tasks, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  createDealForRequest,
  createTaskForRequest,
  deleteDealForRequest,
  deleteTaskForRequest,
  listDealsForRequest,
  listTasksForRequest,
  parseCreateDeal,
  parseCreateTask,
  parseUpdateDeal,
  parseUpdateTask,
  updateDealForRequest,
  updateTaskForRequest,
} from "./crm.server";

const userA = randomUUID();
const userB = randomUUID();
const prospectOfA = randomUUID();
const companyOfA = randomUUID();

const requestAs = (userId: string) =>
  new Request("https://app.example.test/_serverFn/crm", {
    method: "POST",
    headers: { "x-test-user": userId },
  });

beforeAll(async () => {
  session.getCurrentUser.mockImplementation(async (request: Request) => {
    const id = request.headers.get("x-test-user");
    return id ? { id } : null;
  });
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@crm.test` },
      { id: userB, email: `b-${userB}@crm.test` },
    ]);
  await withUser(userA, async (tx) => {
    await tx.insert(prospects).values({ id: prospectOfA, userId: userA, name: "Ana" });
    await tx.insert(companies).values({ id: companyOfA, userId: userA, name: "Acme" });
  });
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB]));
});

describe("tâches", () => {
  let taskOfA = "";

  test("A crée une tâche liée à son prospect", async () => {
    const task = await createTaskForRequest(
      requestAs(userA),
      parseCreateTask({ title: "Rappeler", type: "call", prospectId: prospectOfA }),
    );
    expect(task).toMatchObject({ title: "Rappeler", contact: "Ana", priority: "med" });
    taskOfA = task.id;
  });

  test("B ne voit, ne modifie ni ne supprime la tâche de A", async () => {
    expect(await listTasksForRequest(requestAs(userB))).toEqual([]);
    await expect(
      updateTaskForRequest(
        requestAs(userB),
        parseUpdateTask({ id: taskOfA, patch: { done: true } }),
      ),
    ).rejects.toThrow("Élément introuvable.");
    await expect(deleteTaskForRequest(requestAs(userB), { id: taskOfA })).rejects.toThrow(
      "Élément introuvable.",
    );
  });

  test("B ne peut pas lier une tâche au prospect de A", async () => {
    await expect(
      createTaskForRequest(
        requestAs(userB),
        parseCreateTask({ title: "Vol", type: "email", prospectId: prospectOfA }),
      ),
    ).rejects.toThrow("Prospect ou entreprise introuvable.");
  });

  test("RLS : même sans filtre applicatif, B ne lit pas les lignes de A", async () => {
    const rows = await withUser(userB, (tx) => tx.select().from(tasks));
    expect(rows).toEqual([]);
  });

  test("A met à jour puis supprime sa tâche", async () => {
    const updated = await updateTaskForRequest(
      requestAs(userA),
      parseUpdateTask({ id: taskOfA, patch: { done: true, status: "done" } }),
    );
    expect(updated).toMatchObject({ done: true, status: "done" });
    expect(await deleteTaskForRequest(requestAs(userA), { id: taskOfA })).toEqual({ id: taskOfA });
  });
});

describe("affaires", () => {
  let dealOfA = "";

  test("A crée une affaire liée à son prospect et son entreprise", async () => {
    const deal = await createDealForRequest(
      requestAs(userA),
      parseCreateDeal({
        name: "Licence",
        amount: 1234.56,
        prospectId: prospectOfA,
        companyId: companyOfA,
      }),
    );
    expect(deal).toMatchObject({ amountCents: 123456, amount: 1234.56, company: "Acme" });
    dealOfA = deal.id;
  });

  test("B ne voit, ne modifie ni ne supprime l'affaire de A", async () => {
    expect(await listDealsForRequest(requestAs(userB))).toEqual([]);
    await expect(
      updateDealForRequest(
        requestAs(userB),
        parseUpdateDeal({ id: dealOfA, patch: { stage: "won" } }),
      ),
    ).rejects.toThrow("Élément introuvable.");
    await expect(deleteDealForRequest(requestAs(userB), { id: dealOfA })).rejects.toThrow(
      "Élément introuvable.",
    );
    await expect(
      createDealForRequest(
        requestAs(userB),
        parseCreateDeal({ name: "Vol", companyId: companyOfA }),
      ),
    ).rejects.toThrow("Prospect ou entreprise introuvable.");
  });

  test("supprimer le prospect de A détache l'affaire sans la supprimer", async () => {
    await withUser(userA, (tx) => tx.delete(prospects).where(eq(prospects.id, prospectOfA)));
    const [deal] = await withUser(userA, (tx) =>
      tx.select().from(deals).where(eq(deals.id, dealOfA)),
    );
    expect(deal).toMatchObject({ prospectId: null, userId: userA, companyId: companyOfA });
  });
});
