// src/server/prospects/lead-lists.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", () => ({ getCurrentUser: session.getCurrentUser }));

import { leadListItems, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  addLeadsToListForRequest,
  createLeadListForRequest,
  listLeadListsForRequest,
  parseCreateLeadList,
  parseLeadListLeads,
  parseRenameLeadList,
  parseReorderLeadList,
  parseReorderLeads,
  removeLeadsFromListForRequest,
  renameLeadListForRequest,
  reorderLeadListForRequest,
  reorderLeadsForRequest,
  trashLeadListForRequest,
} from "./lead-lists.server";
import {
  createLeadForRequest,
  listLeadsForRequest,
  parseCreateLead,
  parseListLeads,
  trashLeadsForRequest,
} from "./prospects.server";

const userA = randomUUID();
const userB = randomUUID();
const hostile = "https://attaquant.example";

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

function requestAs(userId: string, origin = appOrigin()): Request {
  return new Request(new URL("/_serverFn/lead-lists", appOrigin()), {
    method: "POST",
    headers: { origin, "x-test-user": userId },
  });
}

async function lead(userId: string, name: string): Promise<string> {
  return (await createLeadForRequest(requestAs(userId), parseCreateLead({ name }))).id;
}

const idsOf = async (userId: string) =>
  (await listLeadsForRequest(requestAs(userId), parseListLeads(undefined))).leads.map((l) => l.id);

beforeAll(async () => {
  session.getCurrentUser.mockImplementation(async (request: Request) => {
    const id = request.headers.get("x-test-user");
    return id ? { id } : null;
  });
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@listes.test` },
      { id: userB, email: `b-${userB}@listes.test` },
    ]);
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB]));
});

describe("listes de prospects", () => {
  let listOfA = "";
  let a1 = "";
  let a2 = "";
  let a3 = "";
  let leadOfB = "";

  beforeAll(async () => {
    a1 = await lead(userA, "A1");
    a2 = await lead(userA, "A2");
    a3 = await lead(userA, "A3");
    leadOfB = await lead(userB, "B1");
  });

  test("A crée, renomme et liste sa liste", async () => {
    const created = await createLeadListForRequest(
      requestAs(userA),
      parseCreateLeadList({ name: "  Chauds  " }),
    );
    expect(created.name).toBe("Chauds");
    listOfA = created.id;
    await renameLeadListForRequest(
      requestAs(userA),
      parseRenameLeadList({ id: listOfA, name: "Très chauds" }),
    );
    expect(await listLeadListsForRequest(requestAs(userA))).toEqual([
      { id: listOfA, name: "Très chauds", leadIds: [] },
    ]);
  });

  test("ajout à la fin, doublons et prospect de B ignorés", async () => {
    const first = await addLeadsToListForRequest(
      requestAs(userA),
      parseLeadListLeads({ listId: listOfA, leadIds: [a2, a1] }),
    );
    expect(first.ids).toEqual([a2, a1]);
    const second = await addLeadsToListForRequest(
      requestAs(userA),
      parseLeadListLeads({ listId: listOfA, leadIds: [a1, leadOfB, a3] }),
    );
    expect(second.ids).toEqual([a3]);
    const [list] = await listLeadListsForRequest(requestAs(userA));
    expect(list?.leadIds).toEqual([a2, a1, a3]);
  });

  test("réordonner la liste : cités d'abord, les autres ensuite", async () => {
    await reorderLeadListForRequest(
      requestAs(userA),
      parseReorderLeadList({ listId: listOfA, leadIds: [a3, a2] }),
    );
    const [list] = await listLeadListsForRequest(requestAs(userA));
    expect(list?.leadIds).toEqual([a3, a2, a1]);
  });

  test("B ne lit, ne modifie ni ne remplit la liste de A", async () => {
    expect(await listLeadListsForRequest(requestAs(userB))).toEqual([]);
    await expect(
      renameLeadListForRequest(requestAs(userB), parseRenameLeadList({ id: listOfA, name: "X" })),
    ).rejects.toThrow("Liste introuvable.");
    await expect(
      addLeadsToListForRequest(
        requestAs(userB),
        parseLeadListLeads({ listId: listOfA, leadIds: [leadOfB] }),
      ),
    ).rejects.toThrow("Liste introuvable.");
    await expect(
      reorderLeadListForRequest(
        requestAs(userB),
        parseReorderLeadList({ listId: listOfA, leadIds: [a1] }),
      ),
    ).rejects.toThrow("Liste introuvable.");
    expect(
      (
        await removeLeadsFromListForRequest(
          requestAs(userB),
          parseLeadListLeads({ listId: listOfA, leadIds: [a1] }),
        )
      ).ids,
    ).toEqual([]);
    await expect(trashLeadListForRequest(requestAs(userB), { id: listOfA })).rejects.toThrow(
      "Liste introuvable.",
    );
    const [list] = await listLeadListsForRequest(requestAs(userA));
    expect(list).toEqual({ id: listOfA, name: "Très chauds", leadIds: [a3, a2, a1] });
  });

  test("la base refuse un élément mélangeant la liste de A et le prospect de B", async () => {
    await expect(
      withUser(userA, (tx) =>
        tx
          .insert(leadListItems)
          .values({ userId: userA, listId: listOfA, leadId: leadOfB, position: 9 }),
      ),
    ).rejects.toThrow();
    await expect(
      withUser(userB, (tx) =>
        tx
          .insert(leadListItems)
          .values({ userId: userB, listId: listOfA, leadId: leadOfB, position: 9 }),
      ),
    ).rejects.toThrow();
  });

  test("origine étrangère et absence de session refusées", async () => {
    await expect(
      createLeadListForRequest(requestAs(userA, hostile), parseCreateLeadList({ name: "X" })),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(
      reorderLeadsForRequest(requestAs(userA, hostile), parseReorderLeads({ leadIds: [a1] })),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(listLeadListsForRequest(requestAs(""))).rejects.toThrow(
      "Authentification requise.",
    );
  });

  test("ordre global : cités d'abord, B intouché, nouveaux prospects à la fin", async () => {
    expect(await idsOf(userA)).toEqual([a3, a2, a1]);
    await reorderLeadsForRequest(requestAs(userA), parseReorderLeads({ leadIds: [a1, leadOfB] }));
    expect(await idsOf(userA)).toEqual([a1, a3, a2]);
    await reorderLeadsForRequest(requestAs(userB), parseReorderLeads({ leadIds: [a2, a3, a1] }));
    expect(await idsOf(userA)).toEqual([a1, a3, a2]);
    const a4 = await lead(userA, "A4");
    expect(await idsOf(userA)).toEqual([a1, a3, a2, a4]);
    const page = await listLeadsForRequest(requestAs(userA), parseListLeads(undefined));
    expect(page.leads.map((l) => l.position)).toEqual([0, 1, 2, undefined]);
  });

  test("prospect à la corbeille absent de la liste, retrait puis liste à la corbeille", async () => {
    await trashLeadsForRequest(requestAs(userA), { ids: [a2] });
    expect((await listLeadListsForRequest(requestAs(userA)))[0]?.leadIds).toEqual([a3, a1]);
    const removed = await removeLeadsFromListForRequest(
      requestAs(userA),
      parseLeadListLeads({ listId: listOfA, leadIds: [a3] }),
    );
    expect(removed.ids).toEqual([a3]);
    expect(await trashLeadListForRequest(requestAs(userA), { id: listOfA })).toEqual({
      id: listOfA,
    });
    expect(await listLeadListsForRequest(requestAs(userA))).toEqual([]);
  });
});

describe("validation des entrées de listes", () => {
  const id = randomUUID();
  test("nom vide, trop long, champ inconnu, doublons et tableaux trop grands refusés", () => {
    const invalid = "Données de prospect invalides.";
    expect(() => parseCreateLeadList({ name: "   " })).toThrow(invalid);
    expect(() => parseCreateLeadList({ name: "x".repeat(81) })).toThrow(invalid);
    expect(() => parseCreateLeadList({ name: "ok", userId: id })).toThrow(invalid);
    expect(() => parseLeadListLeads({ listId: id, leadIds: [id, id] })).toThrow(invalid);
    expect(() => parseLeadListLeads({ listId: id, leadIds: [] })).toThrow(invalid);
    expect(() =>
      parseLeadListLeads({ listId: id, leadIds: Array.from({ length: 501 }, () => randomUUID()) }),
    ).toThrow(invalid);
    expect(() =>
      parseReorderLeads({ leadIds: Array.from({ length: 5001 }, () => randomUUID()) }),
    ).toThrow(invalid);
    expect(() => parseReorderLeads({ leadIds: ["pas-un-uuid"] })).toThrow(invalid);
  });
});
