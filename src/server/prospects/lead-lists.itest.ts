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
  parseAddLeadsToList,
  parseCreateLeadList,
  parseLeadListLayout,
  parseLeadListLeads,
  parseRenameLeadList,
  parseReorderLeadList,
  parseReorderLeads,
  parseLeadsLayout,
  removeLeadsFromListForRequest,
  renameLeadListForRequest,
  reorderLeadListForRequest,
  reorderLeadsForRequest,
  setLeadListLayoutForRequest,
  setLeadsLayoutForRequest,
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
      { id: listOfA, name: "Très chauds", leadIds: [], pages: [{ name: "", leadIds: [] }] },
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
    expect(list).toEqual({
      id: listOfA,
      name: "Très chauds",
      leadIds: [a3, a2, a1],
      pages: [{ name: "", leadIds: [a3, a2, a1] }],
    });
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

describe("pages de « Tous les prospects »", () => {
  const userC = randomUUID();
  beforeAll(async () => {
    await getAuthDatabase()
      .insert(users)
      .values({ id: userC, email: `c-${userC}@listes.test` });
  });
  afterAll(async () => {
    await getAuthDatabase()
      .delete(users)
      .where(inArray(users.id, [userC]));
  });

  test("pages et ordre enregistrés, absents en fin de dernière page, B ignoré", async () => {
    const c1 = await lead(userC, "C1");
    const c2 = await lead(userC, "C2");
    const c3 = await lead(userC, "C3");
    const other = await lead(userB, "B9");
    await setLeadsLayoutForRequest(
      requestAs(userC),
      parseLeadsLayout({ pages: [[c2], [c1, other], []] }),
    );
    const page = await listLeadsForRequest(requestAs(userC), parseListLeads(undefined));
    expect(page.leads.map((l) => [l.id, l.page ?? 0])).toEqual([
      [c2, 0],
      [c1, 1],
      [c3, 2],
    ]);
    const ofB = await listLeadsForRequest(requestAs(userB), parseListLeads(undefined));
    expect(ofB.leads.find((l) => l.id === other)?.page).toBeUndefined();
    await expect(
      setLeadsLayoutForRequest(requestAs(userC, hostile), parseLeadsLayout({ pages: [[c1]] })),
    ).rejects.toThrow("Origine de requête invalide.");
    expect(() => parseLeadsLayout({ pages: [[c1], [c1]] })).toThrow();
    expect(() => parseLeadsLayout({ pages: [] })).toThrow();
  });
});

describe("pages d'une liste", () => {
  let list = "";
  let listOfB = "";
  const x: string[] = [];
  let leadOfB = "";
  const layout = (userId: string, listId: string, pages: { name: string; leadIds: string[] }[]) =>
    setLeadListLayoutForRequest(requestAs(userId), parseLeadListLayout({ listId, pages }));
  const pagesOf = async (userId: string, listId: string) =>
    (await listLeadListsForRequest(requestAs(userId))).find((l) => l.id === listId);

  beforeAll(async () => {
    for (const name of ["X0", "X1", "X2", "X3", "X4"]) x.push(await lead(userA, name));
    leadOfB = await lead(userB, "BX");
    list = (await createLeadListForRequest(requestAs(userA), parseCreateLeadList({ name: "P" })))
      .id;
    listOfB = (await createLeadListForRequest(requestAs(userB), parseCreateLeadList({ name: "Q" })))
      .id;
    await addLeadsToListForRequest(
      requestAs(userA),
      parseAddLeadsToList({ listId: list, leadIds: [x[0], x[1], x[2], x[3]] }),
    );
    await addLeadsToListForRequest(
      requestAs(userB),
      parseAddLeadsToList({ listId: listOfB, leadIds: [leadOfB] }),
    );
  });

  test("mise en page : page vide gardée, étrangers ignorés, manquants recollés à la fin", async () => {
    await layout(userA, list, [
      { name: "  Chauds ", leadIds: [x[2]!, leadOfB, randomUUID(), x[4]!] },
      { name: "", leadIds: [] },
      { name: "Froids", leadIds: [x[0]!] },
    ]);
    expect(await pagesOf(userA, list)).toEqual({
      id: list,
      name: "P",
      leadIds: [x[2], x[0], x[1], x[3]],
      pages: [
        { name: "Chauds", leadIds: [x[2]] },
        { name: "", leadIds: [] },
        { name: "Froids", leadIds: [x[0], x[1], x[3]] },
      ],
    });
    // x4 n'était pas dans la liste, le prospect de B non plus : rien n'a été ajouté.
    expect((await pagesOf(userB, listOfB))?.leadIds).toEqual([leadOfB]);
  });

  test("ajout : à la fin de la page choisie, dernière page par défaut ou si trop loin", async () => {
    await addLeadsToListForRequest(
      requestAs(userA),
      parseAddLeadsToList({ listId: list, leadIds: [x[4]], page: 1 }),
    );
    expect((await pagesOf(userA, list))?.pages.map((p) => p.leadIds)).toEqual([
      [x[2]],
      [x[4]],
      [x[0], x[1], x[3]],
    ]);
    await layout(userA, list, [
      { name: "A", leadIds: [x[0]!, x[1]!] },
      { name: "B", leadIds: [] },
    ]);
    // x2, x4, x3 hors layout : à la fin de la dernière page, dans l'ordre page puis position.
    expect((await pagesOf(userA, list))?.pages).toEqual([
      { name: "A", leadIds: [x[0], x[1]] },
      { name: "B", leadIds: [x[2], x[4], x[3]] },
    ]);
    await removeLeadsFromListForRequest(
      requestAs(userA),
      parseLeadListLeads({ listId: list, leadIds: [x[4]] }),
    );
    await addLeadsToListForRequest(
      requestAs(userA),
      parseAddLeadsToList({ listId: list, leadIds: [x[4]], page: 0 }),
    );
    expect((await pagesOf(userA, list))?.pages[0]?.leadIds).toEqual([x[0], x[1], x[4]]);
    await removeLeadsFromListForRequest(
      requestAs(userA),
      parseLeadListLeads({ listId: list, leadIds: [x[4]] }),
    );
    await addLeadsToListForRequest(
      requestAs(userA),
      parseAddLeadsToList({ listId: list, leadIds: [x[4]], page: 9 }),
    );
    expect((await pagesOf(userA, list))?.pages[1]?.leadIds).toEqual([x[2], x[3], x[4]]);
  });

  test("réordonner la liste garde la page de chaque élément", async () => {
    await reorderLeadListForRequest(
      requestAs(userA),
      parseReorderLeadList({ listId: list, leadIds: [x[4], x[1]] }),
    );
    expect((await pagesOf(userA, list))?.pages.map((p) => p.leadIds)).toEqual([
      [x[1], x[0]],
      [x[4], x[2], x[3]],
    ]);
  });

  test("B ne peut pas mettre en page la liste de A ni y glisser ses prospects", async () => {
    const before = await pagesOf(userA, list);
    await expect(layout(userB, list, [{ name: "", leadIds: [leadOfB] }])).rejects.toThrow(
      "Liste introuvable.",
    );
    await layout(userB, listOfB, [
      { name: "", leadIds: [x[0]!] },
      { name: "", leadIds: [leadOfB] },
    ]);
    expect(await pagesOf(userA, list)).toEqual(before);
    expect((await pagesOf(userB, listOfB))?.pages).toEqual([
      { name: "", leadIds: [] },
      { name: "", leadIds: [leadOfB] },
    ]);
    await expect(layout(userA, randomUUID(), [{ name: "", leadIds: [] }])).rejects.toThrow(
      "Liste introuvable.",
    );
  });

  test("une seule page vide : tout revient sur une page, ordre gardé", async () => {
    await layout(userA, list, [{ name: "", leadIds: [] }]);
    expect((await pagesOf(userA, list))?.pages).toEqual([
      { name: "", leadIds: [x[1], x[0], x[4], x[2], x[3]] },
    ]);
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

  test("mise en page et ajout à une page : limites et objets stricts", () => {
    const invalid = "Données de prospect invalides.";
    const page = (leadIds: string[] = [], name = "") => ({ name, leadIds });
    expect(parseLeadListLayout({ listId: id, pages: [page([], " Chauds ")] }).pages[0]?.name).toBe(
      "Chauds",
    );
    expect(() => parseLeadListLayout({ listId: id, pages: [] })).toThrow(invalid);
    expect(() =>
      parseLeadListLayout({ listId: id, pages: Array.from({ length: 50 }, () => page()) }),
    ).not.toThrow();
    expect(() =>
      parseLeadListLayout({ listId: id, pages: Array.from({ length: 51 }, () => page()) }),
    ).toThrow(invalid);
    expect(() => parseLeadListLayout({ listId: id, pages: [page([], "x".repeat(41))] })).toThrow(
      invalid,
    );
    expect(() => parseLeadListLayout({ listId: id, pages: [page([id]), page([id])] })).toThrow(
      invalid,
    );
    expect(() => parseLeadListLayout({ listId: id, pages: [{ ...page(), position: 1 }] })).toThrow(
      invalid,
    );
    expect(() => parseLeadListLayout({ listId: id, pages: [page()], userId: id })).toThrow(invalid);
    const many = () => Array.from({ length: 2501 }, () => randomUUID());
    expect(() => parseLeadListLayout({ listId: id, pages: [page(many()), page(many())] })).toThrow(
      invalid,
    );
    expect(parseAddLeadsToList({ listId: id, leadIds: [id] }).page).toBeUndefined();
    for (const bad of [-1, 1.5, 50, "1"]) {
      expect(() => parseAddLeadsToList({ listId: id, leadIds: [id], page: bad })).toThrow(invalid);
    }
    expect(() => parseAddLeadsToList({ listId: id, leadIds: [id], userId: id })).toThrow(invalid);
  });
});
