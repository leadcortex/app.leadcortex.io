// src/server/why-now/why-now.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", () => ({ getCurrentUser: session.getCurrentUser }));

import { companySirens, prospects, users } from "../db/auth-schema";
import { getAuthDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import {
  getSignalsForRequest,
  listCompaniesForRequest,
  searchSirenForRequest,
  setSirenForRequest,
} from "./why-now.server";

const userA = randomUUID();
const userB = randomUUID();

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

const requestAs = (userId: string, origin = appOrigin()) =>
  new Request(new URL("/_serverFn/signaux", appOrigin()), {
    method: "POST",
    headers: { origin, "x-test-user": userId },
  });

beforeAll(async () => {
  session.getCurrentUser.mockImplementation(async (request: Request) => {
    const id = request.headers.get("x-test-user");
    return id ? { id } : null;
  });
  await getAuthDatabase()
    .insert(users)
    .values([
      { id: userA, email: `a-${userA}@signaux.test` },
      { id: userB, email: `b-${userB}@signaux.test` },
    ]);
  await withUser(userA, (tx) =>
    tx.insert(prospects).values([
      { userId: userA, name: "P1", companyName: "Acme SAS" },
      { userId: userA, name: "P2", companyName: "  acme sas " },
      { userId: userA, name: "P3", companyName: "Corbeille SA", deletedAt: new Date() },
      { userId: userA, name: "P4", companyName: "" },
    ]),
  );
  await withUser(userB, (tx) =>
    tx.insert(prospects).values({ userId: userB, name: "Q1", companyName: "Secret B" }),
  );
});

afterAll(async () => {
  await getAuthDatabase()
    .delete(users)
    .where(inArray(users.id, [userA, userB]));
});

describe("Pourquoi maintenant", () => {
  test("regroupe les entreprises des prospects actifs de l'utilisateur seulement", async () => {
    const list = await listCompaniesForRequest(requestAs(userA));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ siren: null, status: "unmatched" });
    expect(list[0]?.prospectIds).toHaveLength(2);
  });

  test("confirme puis refuse un SIREN, sans fuite vers un autre utilisateur", async () => {
    await setSirenForRequest(requestAs(userA), { companyName: "ACME SAS", siren: "123456789" });
    let [acme] = await listCompaniesForRequest(requestAs(userA));
    expect(acme).toMatchObject({ siren: "123456789", status: "confirmed" });

    await setSirenForRequest(requestAs(userA), { companyName: "acme sas", siren: null });
    [acme] = await listCompaniesForRequest(requestAs(userA));
    expect(acme).toMatchObject({ siren: null, status: "none" });
    // Aucune correspondance confirmée : pas d'appel externe, pas de signal.
    await expect(
      getSignalsForRequest(requestAs(userA), { companyName: "Acme SAS" }),
    ).resolves.toBeNull();

    const rowsOfB = await withUser(userB, (tx) => tx.select().from(companySirens));
    expect(rowsOfB).toEqual([]);
  });

  test("refuse une entreprise qui n'est pas dans ses prospects", async () => {
    await expect(
      setSirenForRequest(requestAs(userA), { companyName: "Secret B", siren: "123456789" }),
    ).rejects.toThrow("Entreprise introuvable dans vos prospects.");
    await expect(
      searchSirenForRequest(requestAs(userA), { companyName: "Corbeille SA" }),
    ).rejects.toThrow("Entreprise introuvable dans vos prospects.");
  });

  test("refuse une autre origine et l'absence de session", async () => {
    await expect(
      setSirenForRequest(requestAs(userA, "https://attaquant.example"), {
        companyName: "Acme SAS",
        siren: "123456789",
      }),
    ).rejects.toThrow("Origine de requête invalide.");
    await expect(
      searchSirenForRequest(requestAs(userA, "https://attaquant.example"), {
        companyName: "Acme SAS",
      }),
    ).rejects.toThrow("Origine de requête invalide.");
    const anonymous = new Request(new URL("/_serverFn/signaux", appOrigin()));
    await expect(listCompaniesForRequest(anonymous)).rejects.toThrow("Authentification requise.");
  });
});
