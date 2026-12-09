// src/server/prospects/prospects.mapper.server.test.ts

import { describe, expect, test } from "vitest";

import { leadInputSchema } from "@shared/domain/lead";
import {
  inputToInsert,
  patchToUpdate,
  rowToLead,
  type ProspectRow,
} from "./prospects.mapper.server";

const userId = "11111111-1111-4111-8111-111111111111";

function row(overrides: Partial<ProspectRow> = {}): ProspectRow {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    userId,
    email: "ana@exemple.fr",
    companyName: "Acme",
    status: "enriched",
    enrichmentData: null,
    name: "Ana",
    title: "CTO",
    industry: "SaaS",
    location: "Lyon",
    score: 7.5,
    stage: "contacted",
    saved: true,
    tags: ["chaud"],
    notes: "Rappeler",
    signal: "Levée",
    phone: "+33 6",
    avatarUrl: "https://exemple.fr/a.png",
    companyLogoUrl: null,
    linkedinUrl: "https://linkedin.com/in/ana",
    websiteUrl: null,
    nextFollowUpAt: null,
    lastContactedAt: null,
    deletedAt: null,
    position: null,
    page: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("mapper prospects", () => {
  test("aller-retour d'un prospect complet, sans userId ni dates", () => {
    const lead = rowToLead(row());
    expect(lead).toEqual({
      id: "22222222-2222-4222-8222-222222222222",
      name: "Ana",
      title: "CTO",
      company: "Acme",
      industry: "SaaS",
      location: "Lyon",
      status: "enriched",
      score: 7.5,
      email: "ana@exemple.fr",
      phone: "+33 6",
      signal: "Levée",
      stage: "contacted",
      saved: true,
      avatarUrl: "https://exemple.fr/a.png",
      linkedin: "https://linkedin.com/in/ana",
      tags: ["chaud"],
      notes: "Rappeler",
    });
    expect(lead).not.toHaveProperty("userId");
  });

  test("score null reste null", () => {
    expect(rowToLead(row({ score: null })).score).toBeNull();
  });

  test("statut ou étape inconnus : valeurs sûres", () => {
    const lead = rowToLead(row({ status: "raw", stage: "bizarre" }));
    expect(lead.status).toBe("queued");
    expect(lead.stage).toBeUndefined();
  });

  test("champs null deviennent absents", () => {
    const lead = rowToLead(row({ email: null, companyName: null, notes: null }));
    expect(lead.email).toBeUndefined();
    expect(lead.company).toBe("");
    expect(lead).not.toHaveProperty("notes");
  });

  test("tags vides : tableau vide en base", () => {
    const insert = inputToInsert(leadInputSchema.parse({ name: "Ana" }), userId);
    expect(insert.tags).toEqual([]);
    expect(insert.userId).toBe(userId);
    expect(insert).not.toHaveProperty("id");
    expect(rowToLead(row({ tags: [] })).tags).toEqual([]);
  });

  test("création : email en minuscules, entreprise vide en null", () => {
    const insert = inputToInsert(
      leadInputSchema.parse({ name: "Ana", email: "Ana@Exemple.FR", website: "https://a.fr" }),
      userId,
    );
    expect(insert.email).toBe("ana@exemple.fr");
    expect(insert.companyName).toBeNull();
    expect(insert.websiteUrl).toBe("https://a.fr");
  });

  test("patch : seulement les clés présentes et updatedAt", () => {
    const update = patchToUpdate({ saved: true });
    expect(Object.keys(update).sort()).toEqual(["saved", "updatedAt"]);
  });

  test("patch : null efface, company et liens renommés", () => {
    const update = patchToUpdate({ email: null, company: "Beta", linkedin: null });
    expect(update).toMatchObject({ email: null, companyName: "Beta", linkedinUrl: null });
  });
});
