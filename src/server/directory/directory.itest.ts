// src/server/directory/directory.itest.ts

import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));
vi.mock("../auth/session.server", () => ({ getCurrentUser: session.getCurrentUser }));

import { companyDirectory } from "../db/auth-schema";
import { getDatabase } from "../db/database.server";
import { withUser } from "../db/with-user.server";
import { createMemoryRateLimitStorage } from "../security/rate-limit.server";
import { resetSecCache, type SourceCompany } from "./directory-sources.server";
import {
  recordDirectoryUseForRequest,
  resetDirectoryCache,
  searchDirectory,
  storeCompanies,
} from "./directory.server";

const owner = () => {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL is required for this test.");
  return postgres(url, { max: 1, onnotice: () => undefined });
};

const reader = randomUUID();
const store = (found: SourceCompany[]) => withUser(reader, (tx) => storeCompanies(tx, found));

const tag = `itest${randomUUID().slice(0, 8)}`;
const siren = () => String(randomInt(100_000_000, 999_999_999));

function company(overrides: Partial<SourceCompany>): SourceCompany {
  return {
    id: siren(),
    name: `${tag} Société`,
    domain: null,
    industry: "Commerce",
    industryCode: "47.11F",
    location: "LYON (69001)",
    city: "LYON",
    postalCode: "69001",
    region: "84",
    countryCode: "FR",
    employees: 10,
    size: "10-19",
    category: "PME",
    active: true,
    createdAt: "2001-02-03",
    source: "SIRENE",
    sourceUrl: "https://annuaire-entreprises.data.gouv.fr/entreprise/x",
    storable: true,
    ...overrides,
  };
}

function appOrigin(): string {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required for this test.");
  return new URL(value).origin;
}

function request(origin = appOrigin()): Request {
  return new Request(new URL("/_serverFn/annuaire", appOrigin()), {
    method: "POST",
    headers: { origin },
  });
}

async function row(sourceId: string) {
  const [found] = await getDatabase()
    .select()
    .from(companyDirectory)
    .where(eq(companyDirectory.sourceId, sourceId));
  return found;
}

beforeEach(() => {
  resetDirectoryCache();
  resetSecCache();
  session.getCurrentUser.mockResolvedValue({ id: randomUUID() });
});

afterAll(async () => {
  const sqlOwner = owner();
  await sqlOwner`DELETE FROM company_directory WHERE name LIKE ${`${tag}%`}`;
  await sqlOwner.end();
});

describe("annuaire partagé", () => {
  test("enregistre les sociétés, jamais les personnes physiques ni la diffusion partielle", async () => {
    const societe = company({});
    const personne = company({ name: `${tag} Jean Dupont`, storable: false });
    expect(await store([societe, personne])).toBe(1);
    expect(await row(societe.id)).toMatchObject({ country: "FR", searchName: `${tag} societe` });
    expect(await row(personne.id)).toBeUndefined();
  });

  test("une mise à jour garde le site déjà connu", async () => {
    const fiche = company({ domain: "exemple.fr" });
    await store([fiche]);
    await store([{ ...fiche, domain: null, employees: 50 }]);
    expect(await row(fiche.id)).toMatchObject({ domain: "exemple.fr", employees: 50 });
  });

  test("l'application ne peut ni masquer/démasquer, ni supprimer une fiche", async () => {
    const fiche = company({});
    await store([fiche]);
    await expect(
      getDatabase()
        .update(companyDirectory)
        .set({ hidden: true })
        .where(eq(companyDirectory.sourceId, fiche.id)),
    ).rejects.toThrow();
    await expect(
      getDatabase().delete(companyDirectory).where(eq(companyDirectory.sourceId, fiche.id)),
    ).rejects.toThrow();
    await expect(
      getDatabase().execute(
        sql`insert into company_directory (source, source_id, country, name, search_name, source_url, hidden)
            values ('SIRENE', ${siren()}, 'FR', ${`${tag} x`}, 'x', 'https://x', true)`,
      ),
    ).rejects.toThrow();
  });

  test("une fiche retirée (opposition) n'apparaît plus, même si le registre la renvoie", async () => {
    const visible = company({ name: `${tag} Alpha Visible` });
    const retiree = company({ name: `${tag} Alpha Retiree` });
    await store([visible, retiree]);
    const sqlOwner = owner();
    await sqlOwner`UPDATE company_directory SET hidden = true WHERE source_id = ${retiree.id}`;
    await sqlOwner.end();

    const fetcher = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("recherche-entreprises")
        ? Response.json({
            results: [{ siren: retiree.id, nom_complet: retiree.name }],
          })
        : Response.json({}, { status: 503 }),
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const results = await searchDirectory(
      reader,
      { query: `${tag} alpha`, country: "FR", limit: 20 },
      fetcher as unknown as typeof fetch,
    );
    error.mockRestore();
    expect(results.map((r) => r.id)).toEqual([visible.id]);
  });

  test("les registres en panne : la base LeadCortex répond quand même", async () => {
    const fiche = company({ name: `${tag} Beta Locale`, domain: "beta.fr" });
    await store([fiche]);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetcher = vi.fn(async () => Response.json({}, { status: 503 }));
    const results = await searchDirectory(
      reader,
      { query: `${tag} beta`, country: "ALL", limit: 20 },
      fetcher as unknown as typeof fetch,
    );
    error.mockRestore();
    expect(results).toEqual([
      expect.objectContaining({ id: fiche.id, domain: "beta.fr", location: "LYON (69001)" }),
    ]);
  });

  test("un usage est compté ; le site d'un client ne remplace jamais un site connu", async () => {
    const sansSite = company({});
    const avecSite = company({ domain: "officiel.fr" });
    await store([sansSite, avecSite]);
    const storage = createMemoryRateLimitStorage();

    await recordDirectoryUseForRequest(
      request(),
      { id: sansSite.id, domain: "client.fr" },
      storage,
    );
    await recordDirectoryUseForRequest(
      request(),
      { id: avecSite.id, domain: "pirate.fr" },
      storage,
    );

    expect(await row(sansSite.id)).toMatchObject({
      useCount: 1,
      domain: "client.fr",
      domainOrigin: "user",
    });
    expect(await row(avecSite.id)).toMatchObject({ useCount: 1, domain: "officiel.fr" });
  });

  test("refuse une autre origine et un visiteur non connecté", async () => {
    const storage = createMemoryRateLimitStorage();
    await expect(
      recordDirectoryUseForRequest(request("https://attaquant.example"), { id: siren() }, storage),
    ).rejects.toThrow("Origine");
    session.getCurrentUser.mockResolvedValue(null);
    await expect(recordDirectoryUseForRequest(request(), { id: siren() }, storage)).rejects.toThrow(
      "Authentification",
    );
  });
});
