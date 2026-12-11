// src/server/companies/companies.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", () => ({ getCurrentUser: session.getCurrentUser }));

import { companies, prospects, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  createCompanyForRequest,
  deleteCompanyForRequest,
  getCompanyForRequest,
  listCompaniesForRequest,
  parseCreateCompany,
  parseListCompanies,
  parseUpdateCompany,
  syncCompaniesFromProspectsForRequest,
  updateCompanyForRequest,
} from "./companies.server";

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
  return new Request(new URL("/_serverFn/companies", appOrigin()), {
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
      { id: userA, email: `a-${userA}@companies.test` },
      { id: userB, email: `b-${userB}@companies.test` },
      { id: userC, email: `c-${userC}@companies.test` },
    ]);
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB, userC]));
});

describe("API Entreprises", () => {
  let companyOfA = "";

  test("A crée une entreprise avec seulement un nom", async () => {
    const company = await createCompanyForRequest(
      requestAs(userA),
      parseCreateCompany({ name: "Acme" }),
    );
    expect(company).toMatchObject({ name: "Acme", domain: "", employees: 0, intent: "warm" });
    expect(company).not.toHaveProperty("userId");
    companyOfA = company.id;
  });

  test("A lit, modifie, efface un champ et liste son entreprise", async () => {
    expect((await getCompanyForRequest(requestAs(userA), { id: companyOfA })).name).toBe("Acme");
    const updated = await updateCompanyForRequest(
      requestAs(userA),
      parseUpdateCompany({
        id: companyOfA,
        patch: { employees: 12, website: "https://acme.fr", tags: ["chaud"] },
      }),
    );
    expect(updated).toMatchObject({ employees: 12, website: "https://acme.fr", tags: ["chaud"] });
    const cleared = await updateCompanyForRequest(
      requestAs(userA),
      parseUpdateCompany({ id: companyOfA, patch: { website: null } }),
    );
    expect(cleared).not.toHaveProperty("website");
    const page = await listCompaniesForRequest(requestAs(userA), parseListCompanies(undefined));
    expect(page.companies.map((company) => company.id)).toEqual([companyOfA]);
    expect(page.nextOffset).toBeNull();
  });

  test("B reçoit la réponse d'une entreprise absente", async () => {
    const absent = "Entreprise introuvable.";
    await expect(getCompanyForRequest(requestAs(userB), { id: companyOfA })).rejects.toThrow(
      absent,
    );
    await expect(
      updateCompanyForRequest(
        requestAs(userB),
        parseUpdateCompany({ id: companyOfA, patch: { name: "Volée" } }),
      ),
    ).rejects.toThrow(absent);
    await expect(deleteCompanyForRequest(requestAs(userB), { id: companyOfA })).rejects.toThrow(
      absent,
    );
    await expect(getCompanyForRequest(requestAs(userB), { id: randomUUID() })).rejects.toThrow(
      absent,
    );
    const seen = await listCompaniesForRequest(requestAs(userB), parseListCompanies(undefined));
    expect(seen.companies).toEqual([]);
    expect((await getCompanyForRequest(requestAs(userA), { id: companyOfA })).name).toBe("Acme");
  });

  test("id, userId et pagination excessive refusés avant la base", () => {
    const invalid = "Données d'entreprise invalides.";
    expect(() => parseUpdateCompany({ id: companyOfA, patch: { userId: userA } })).toThrow(invalid);
    expect(() => parseCreateCompany({ name: "X", userId: userB })).toThrow(invalid);
    expect(() => parseCreateCompany({ name: "X", id: randomUUID() })).toThrow(invalid);
    expect(() => parseListCompanies({ limit: 1000 })).toThrow(invalid);
  });

  test("origine étrangère et absence de session refusées, rien n'est écrit", async () => {
    const origin = "Origine de requête invalide.";
    await expect(
      createCompanyForRequest(requestAs(userA, hostile), parseCreateCompany({ name: "Pirate" })),
    ).rejects.toThrow(origin);
    await expect(
      updateCompanyForRequest(
        requestAs(userA, hostile),
        parseUpdateCompany({ id: companyOfA, patch: { name: "X" } }),
      ),
    ).rejects.toThrow(origin);
    await expect(
      deleteCompanyForRequest(requestAs(userA, hostile), { id: companyOfA }),
    ).rejects.toThrow(origin);
    await expect(
      createCompanyForRequest(requestAs(""), parseCreateCompany({ name: "Anonyme" })),
    ).rejects.toThrow("Authentification requise.");
    await expect(
      listCompaniesForRequest(requestAs(""), parseListCompanies(undefined)),
    ).rejects.toThrow("Authentification requise.");
    const rows = await withUser(userA, (tx) => tx.select().from(companies));
    expect(rows.map((row) => row.name)).toEqual(["Acme"]);
  });

  test("la 61e création de la minute est refusée", async () => {
    const input = parseCreateCompany({ name: "Rafale" });
    for (let index = 0; index < 60; index += 1) {
      await createCompanyForRequest(requestAs(userC), input);
    }
    await expect(createCompanyForRequest(requestAs(userC), input)).rejects.toThrow(
      "Trop de créations.",
    );
    const page = await listCompaniesForRequest(requestAs(userC), parseListCompanies(undefined));
    expect(page.companies).toHaveLength(50);
    expect(page.nextOffset).toBe(50);
  });

  test("A supprime son entreprise", async () => {
    expect(await deleteCompanyForRequest(requestAs(userA), { id: companyOfA })).toEqual({
      id: companyOfA,
    });
    await expect(getCompanyForRequest(requestAs(userA), { id: companyOfA })).rejects.toThrow(
      "Entreprise introuvable.",
    );
  });

  test("crée une fiche par entreprise des prospects actifs, une seule fois", async () => {
    await withUser(userB, (tx) =>
      tx.insert(prospects).values([
        { userId: userB, name: "P1", companyName: " Globex ", location: "Nantes" },
        { userId: userB, name: "P2", companyName: "globex", industry: "Logiciel" },
        { userId: userB, name: "P3", companyName: "—" },
        { userId: userB, name: "P4", companyName: "Corbeille SA", deletedAt: new Date() },
        { userId: userB, name: "P5", companyName: "Déjà là" },
      ]),
    );
    await createCompanyForRequest(requestAs(userB), parseCreateCompany({ name: "déjà là" }));

    const created = await syncCompaniesFromProspectsForRequest(requestAs(userB));
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ name: "Globex", industry: "Logiciel", location: "Nantes" });
    expect(await syncCompaniesFromProspectsForRequest(requestAs(userB))).toEqual([]);
    // Rien chez un autre utilisateur.
    expect(await syncCompaniesFromProspectsForRequest(requestAs(userA))).toEqual([]);
    await expect(syncCompaniesFromProspectsForRequest(requestAs(userB, hostile))).rejects.toThrow(
      "Origine de requête invalide.",
    );
  });
});
