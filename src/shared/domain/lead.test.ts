// src/shared/domain/lead.test.ts

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import {
  createActivitySchema,
  importLeadsSchema,
  leadIdSchema,
  leadIdsSchema,
  leadInputSchema,
  leadPatchSchema,
  listLeadsSchema,
  toLeadInput,
} from "./lead";

describe("schémas Prospect", () => {
  test("accepte un prospect avec seulement un nom", () => {
    const lead = leadInputSchema.parse({ name: "Ana" });
    expect(lead).toMatchObject({ name: "Ana", status: "queued", score: null, company: "" });
  });

  test("refuse un nom vide, un email invalide et un score hors 0..10", () => {
    expect(leadInputSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(leadInputSchema.safeParse({ name: "A", email: "x" }).success).toBe(false);
    expect(leadInputSchema.safeParse({ name: "A", score: 11 }).success).toBe(false);
    expect(leadInputSchema.safeParse({ name: "A", score: -1 }).success).toBe(false);
  });

  test("accepte un e-mail entouré d'espaces et le nettoie", () => {
    expect(leadInputSchema.parse({ name: "A", email: "  ana@exemple.fr  " }).email).toBe(
      "ana@exemple.fr",
    );
    expect(leadPatchSchema.parse({ email: " ana@exemple.fr " }).email).toBe("ana@exemple.fr");
  });

  test("avatar et logo : https seulement", () => {
    for (const key of ["avatarUrl", "companyLogoUrl"]) {
      const value = "http://exemple.fr/a.png";
      expect(leadInputSchema.safeParse({ name: "A", [key]: value }).success).toBe(false);
      expect(leadPatchSchema.safeParse({ [key]: value }).success).toBe(false);
      expect(
        leadInputSchema.safeParse({ name: "A", [key]: "https://exemple.fr/a.png" }).success,
      ).toBe(true);
    }
  });

  test("refuse id et userId à la création", () => {
    expect(leadInputSchema.safeParse({ name: "A", id: crypto.randomUUID() }).success).toBe(false);
    expect(leadInputSchema.safeParse({ name: "A", userId: crypto.randomUUID() }).success).toBe(
      false,
    );
  });

  test("refuse un champ inconnu, id ou userId dans un patch", () => {
    expect(leadPatchSchema.safeParse({ userId: "x" }).success).toBe(false);
    expect(leadPatchSchema.safeParse({ id: crypto.randomUUID() }).success).toBe(false);
    expect(leadPatchSchema.safeParse({ inconnu: 1 }).success).toBe(false);
    expect(leadPatchSchema.parse({ saved: true })).toEqual({ saved: true });
  });

  test("un patch ne remet pas les valeurs par défaut", () => {
    expect(leadPatchSchema.parse({ name: "B" })).toEqual({ name: "B" });
  });

  test("refuse les liens qui ne sont pas http(s)", () => {
    expect(leadInputSchema.safeParse({ name: "A", website: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(leadInputSchema.safeParse({ name: "A", avatarUrl: "data:text/html,x" }).success).toBe(
      false,
    );
    expect(
      leadInputSchema.safeParse({ name: "A", linkedin: "https://linkedin.com/in/a" }).success,
    ).toBe(true);
  });

  test("borne les longueurs et le nombre d'étiquettes", () => {
    expect(leadInputSchema.safeParse({ name: "a".repeat(201) }).success).toBe(false);
    expect(leadInputSchema.safeParse({ name: "A", notes: "a".repeat(5001) }).success).toBe(false);
    expect(
      leadInputSchema.safeParse({ name: "A", tags: Array.from({ length: 51 }, (_, i) => `t${i}`) })
        .success,
    ).toBe(false);
  });

  test("pagination bornée à 100", () => {
    expect(listLeadsSchema.parse(undefined)).toEqual({ limit: 50, offset: 0 });
    expect(listLeadsSchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(listLeadsSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(listLeadsSchema.safeParse({ offset: -1 }).success).toBe(false);
    expect(listLeadsSchema.safeParse({ limit: 10, userId: "x" }).success).toBe(false);
  });

  test("identifiant de prospect : uuid seulement", () => {
    expect(leadIdSchema.safeParse({ id: "l1" }).success).toBe(false);
    expect(leadIdSchema.safeParse({ id: crypto.randomUUID(), userId: "x" }).success).toBe(false);
  });

  test("le module partagé n'importe rien du serveur", () => {
    const source = readFileSync(new URL("./lead.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/from\s+["'][^"']*(server|drizzle|node:)/);
  });
});

describe("photo recadrée, relance, lots et activités", () => {
  test("image en data URL : PNG, JPEG ou WebP seulement", () => {
    expect(
      leadPatchSchema.safeParse({ avatarUrl: "data:image/png;base64,iVBORw0KGgo=" }).success,
    ).toBe(true);
    expect(
      leadPatchSchema.safeParse({ avatarUrl: "data:image/svg+xml;base64,PHN2Zz4=" }).success,
    ).toBe(false);
    expect(leadPatchSchema.safeParse({ avatarUrl: "data:image/png;base64,<script>" }).success).toBe(
      false,
    );
  });

  test("prochaine relance : date ISO ou null", () => {
    expect(leadPatchSchema.safeParse({ nextFollowUpAt: "2027-01-05T09:00:00.000Z" }).success).toBe(
      true,
    );
    expect(leadPatchSchema.safeParse({ nextFollowUpAt: null }).success).toBe(true);
    expect(leadPatchSchema.safeParse({ nextFollowUpAt: "demain" }).success).toBe(false);
  });

  test("lots bornés : 500 identifiants, 200 lignes d'import", () => {
    const ids = (n: number) => Array.from({ length: n }, () => crypto.randomUUID());
    expect(leadIdsSchema.safeParse({ ids: ids(500) }).success).toBe(true);
    expect(leadIdsSchema.safeParse({ ids: ids(501) }).success).toBe(false);
    expect(leadIdsSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(importLeadsSchema.safeParse({ leads: [{ name: "A", userId: "x" }] }).success).toBe(
      false,
    );
  });

  test("activité : type connu, titre borné", () => {
    const base = { prospectId: crypto.randomUUID(), title: "Appel" };
    expect(createActivitySchema.safeParse({ ...base, kind: "call" }).success).toBe(true);
    expect(createActivitySchema.safeParse({ ...base, kind: "sql" }).success).toBe(false);
    expect(
      createActivitySchema.safeParse({ ...base, kind: "note", title: "a".repeat(201) }).success,
    ).toBe(false);
  });

  test("toLeadInput garde la ligne sans ses champs invalides", () => {
    expect(toLeadInput({ name: "A", email: "x", website: "acme.fr", userId: "u" })).toEqual(
      expect.objectContaining({ name: "A", website: "https://acme.fr" }),
    );
    expect(toLeadInput({ name: "A", email: "x" })).not.toHaveProperty("email");
    expect(toLeadInput({ email: "a@b.fr" })).toBeNull();
  });
});
