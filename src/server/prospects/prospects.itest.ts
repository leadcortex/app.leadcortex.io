// src/server/prospects/prospects.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", () => ({ getCurrentUser: session.getCurrentUser }));

import { prospects, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  createLeadForRequest,
  deleteLeadForRequest,
  getLeadForRequest,
  listLeadsForRequest,
  parseCreateLead,
  parseListLeads,
  parseUpdateLead,
  updateLeadForRequest,
} from "./prospects.server";

const userA = randomUUID();
const userB = randomUUID();
const userC = randomUUID();
const hostile = "https://attaquant.example";

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

function requestAs(userId: string, origin = appOrigin()): Request {
  return new Request(new URL("/_serverFn/prospects", appOrigin()), {
    method: "POST",
    headers: { origin, "x-test-user": userId },
  });
}

beforeAll(async () => {
  session.getCurrentUser.mockImplementation(async (request: Request) => {
    const id = request.headers.get("x-test-user");
    return id ? { id } : null;
  });
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@prospects.test` },
      { id: userB, email: `b-${userB}@prospects.test` },
      { id: userC, email: `c-${userC}@prospects.test` },
    ]);
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB, userC]));
});

describe("API Prospects", () => {
  let leadOfA = "";

  test("A crée un prospect avec seulement un nom", async () => {
    const lead = await createLeadForRequest(requestAs(userA), parseCreateLead({ name: "Ana" }));
    expect(lead).toMatchObject({ name: "Ana", status: "queued", score: null, company: "" });
    expect(lead).not.toHaveProperty("userId");
    leadOfA = lead.id;
  });

  test("A lit, modifie et liste son prospect", async () => {
    expect((await getLeadForRequest(requestAs(userA), { id: leadOfA })).name).toBe("Ana");
    const updated = await updateLeadForRequest(
      requestAs(userA),
      parseUpdateLead({ id: leadOfA, patch: { score: 8, company: "Acme", tags: ["chaud"] } }),
    );
    expect(updated).toMatchObject({ score: 8, company: "Acme", tags: ["chaud"] });
    const page = await listLeadsForRequest(requestAs(userA), parseListLeads(undefined));
    expect(page.leads.map((lead) => lead.id)).toEqual([leadOfA]);
    expect(page.nextOffset).toBeNull();
  });

  test("B ne lit, ne modifie ni ne supprime le prospect de A : réponse de prospect absent", async () => {
    await expect(getLeadForRequest(requestAs(userB), { id: leadOfA })).rejects.toThrow(
      "Prospect introuvable.",
    );
    await expect(
      updateLeadForRequest(
        requestAs(userB),
        parseUpdateLead({ id: leadOfA, patch: { name: "Volé" } }),
      ),
    ).rejects.toThrow("Prospect introuvable.");
    await expect(deleteLeadForRequest(requestAs(userB), { id: leadOfA })).rejects.toThrow(
      "Prospect introuvable.",
    );
    await expect(getLeadForRequest(requestAs(userB), { id: randomUUID() })).rejects.toThrow(
      "Prospect introuvable.",
    );
    expect((await listLeadsForRequest(requestAs(userB), parseListLeads(undefined))).leads).toEqual(
      [],
    );
    expect((await getLeadForRequest(requestAs(userA), { id: leadOfA })).name).toBe("Ana");
  });

  test("patch avec userId ou id refusé avant la base", () => {
    expect(() => parseUpdateLead({ id: leadOfA, patch: { userId: userA } })).toThrow(
      "Données de prospect invalides.",
    );
    expect(() => parseUpdateLead({ id: leadOfA, patch: { id: randomUUID() } })).toThrow(
      "Données de prospect invalides.",
    );
    expect(() => parseCreateLead({ name: "X", userId: userB })).toThrow(
      "Données de prospect invalides.",
    );
    expect(() => parseListLeads({ limit: 1000 })).toThrow("Données de prospect invalides.");
  });

  test("origine étrangère et absence de session refusées, rien n'est écrit", async () => {
    await expect(
      createLeadForRequest(requestAs(userA, hostile), parseCreateLead({ name: "Pirate" })),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(
      updateLeadForRequest(
        requestAs(userA, hostile),
        parseUpdateLead({ id: leadOfA, patch: { name: "X" } }),
      ),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(deleteLeadForRequest(requestAs(userA, hostile), { id: leadOfA })).rejects.toThrow(
      "Origine de requête invalide.",
    );
    await expect(
      createLeadForRequest(requestAs(""), parseCreateLead({ name: "Anonyme" })),
    ).rejects.toThrow("Authentification requise.");
    await expect(listLeadsForRequest(requestAs(""), parseListLeads(undefined))).rejects.toThrow(
      "Authentification requise.",
    );
    const rows = await withUser(userA, (tx) => tx.select().from(prospects));
    expect(rows.map((row) => row.name)).toEqual(["Ana"]);
  });

  test("pagination bornée et page suivante", async () => {
    for (let index = 0; index < 3; index += 1) {
      await createLeadForRequest(requestAs(userA), parseCreateLead({ name: `P${index}` }));
    }
    const first = await listLeadsForRequest(requestAs(userA), parseListLeads({ limit: 2 }));
    expect(first.leads).toHaveLength(2);
    expect(first.nextOffset).toBe(2);
    const second = await listLeadsForRequest(
      requestAs(userA),
      parseListLeads({ limit: 2, offset: 2 }),
    );
    expect(second.leads).toHaveLength(2);
    expect(second.nextOffset).toBeNull();
    const ids = new Set([...first.leads, ...second.leads].map((lead) => lead.id));
    expect(ids.size).toBe(4);
  });

  test("la 61e création de la minute est refusée", async () => {
    const input = parseCreateLead({ name: "Rafale" });
    for (let index = 0; index < 60; index += 1) {
      await createLeadForRequest(requestAs(userC), input);
    }
    await expect(createLeadForRequest(requestAs(userC), input)).rejects.toThrow(
      "Trop de créations.",
    );
    const rows = await withUser(userC, (tx) => tx.select().from(prospects));
    expect(rows).toHaveLength(60);
  });

  test("A supprime son prospect", async () => {
    expect(await deleteLeadForRequest(requestAs(userA), { id: leadOfA })).toEqual({ id: leadOfA });
    await expect(getLeadForRequest(requestAs(userA), { id: leadOfA })).rejects.toThrow(
      "Prospect introuvable.",
    );
  });
});
