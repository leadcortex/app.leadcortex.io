// frontend/lib/__tests__/people-csv.test.ts

import { describe, expect, test } from "vitest";

import {
  csvFileName,
  leadsToCsv,
  neutralizeFormula,
  parseCsv,
  prepareImport,
} from "@/lib/people/csv";
import { toServerPatch, withScheme } from "@/lib/people/lead-sync";
import { safeHref } from "@/lib/people/safe-link";

describe("export CSV", () => {
  test("neutralise les cellules qui seraient des formules", () => {
    for (const value of ["=1+1", "+33 6", "-2", "@SUM(A1)", "\tx", "\rx"]) {
      expect(neutralizeFormula(value).startsWith("'")).toBe(true);
    }
    expect(neutralizeFormula("Ana")).toBe("Ana");
  });

  test("guillemets échappés, BOM et séparateur « ; »", () => {
    const csv = leadsToCsv([
      {
        id: "1",
        name: 'Ana "la" =HYPERLINK("x")',
        title: "",
        company: "Acme; SA",
        industry: "",
        location: "",
        status: "queued",
        score: 7,
        phone: "+33 6",
      },
    ]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Ana ""la"" =HYPERLINK(""x"")"');
    expect(csv).toContain('"Acme; SA"');
    expect(csv).toContain(`"'+33 6"`);
    const [, row] = parseCsv(csv);
    expect(row?.[0]).toBe('Ana "la" =HYPERLINK("x")');
  });
});

describe("import CSV", () => {
  test("lit « , » ou « ; », guillemets et retours à la ligne", () => {
    expect(parseCsv('a,b\n"x, y","l1\nl2"\n')).toEqual([
      ["a", "b"],
      ["x, y", "l1\nl2"],
    ]);
    expect(parseCsv("a;b\r\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("associe les colonnes, valide, dédoublonne et refuse les liens dangereux", () => {
    const rows = parseCsv(
      [
        "Prénom;Nom;Email;Entreprise;LinkedIn;Étape;Score;Colonne inconnue",
        "Ana;Martin;ana@acme.fr;Acme;linkedin.com/in/ana;Contacté;8,5;x",
        "Ana;Martin;ANA@acme.fr;Acme;;;;",
        ";;sans-nom@acme.fr;Acme;;;;",
        "Bob;Durand;pas-un-email;Beta;javascript:alert(1);Inconnu;99;",
      ].join("\n"),
    );
    const preview = prepareImport(rows);
    expect(preview.unknownHeaders).toEqual(["Colonne inconnue"]);
    expect(preview.invalid).toBe(1);
    expect(preview.duplicatesInFile).toBe(1);
    expect(preview.valid).toHaveLength(2);
    expect(preview.valid[0]).toMatchObject({
      name: "Ana Martin",
      email: "ana@acme.fr",
      company: "Acme",
      linkedin: "https://linkedin.com/in/ana",
      stage: "contacted",
      score: 8.5,
    });
    // Champs invalides retirés, la ligne est gardée avec son nom.
    expect(preview.valid[1]).toMatchObject({ name: "Bob Durand", company: "Beta" });
    expect(preview.valid[1]).not.toHaveProperty("email");
    expect(preview.valid[1]).not.toHaveProperty("linkedin");
    expect(preview.valid[1]).not.toHaveProperty("score", 99);
  });
});

describe("liens et patchs", () => {
  test("safeHref n'accepte que http(s)", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref(" JAVASCRIPT:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("linkedin.com/in/a")).toBe("https://linkedin.com/in/a");
    expect(safeHref("https://exemple.fr/a")).toBe("https://exemple.fr/a");
    expect(safeHref(undefined)).toBeNull();
  });

  test("patch : vide = effacé, lien complété, valeur dangereuse refusée", () => {
    expect(toServerPatch({ signal: undefined, email: "" })).toEqual({ signal: null, email: null });
    expect(toServerPatch({ website: "acme.fr" })).toEqual({ website: "https://acme.fr" });
    expect(withScheme("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(() => toServerPatch({ website: "javascript:alert(1)" })).toThrow("site web");
    expect(toServerPatch({ id: "x", deletedAt: "y", name: "A" } as never)).toEqual({ name: "A" });
  });
});

describe("export d'une liste du tableur", () => {
  test("fichier nommé comme la liste, sans caractères interdits", () => {
    expect(csvFileName("Salon Lyon")).toBe("Salon Lyon.csv");
    expect(csvFileName('  a/b:c*?"<>|  ')).toBe("a b c.csv");
    expect(csvFileName("..")).toBe("prospects.csv");
    expect(csvFileName("")).toBe("prospects.csv");
  });

  test("lignes dans l'ordre affiché", () => {
    const base = {
      title: "",
      company: "",
      industry: "",
      location: "",
      status: "queued" as const,
      score: null,
    };
    const csv = leadsToCsv([
      { ...base, id: "2", name: "Zoé" },
      { ...base, id: "1", name: "Ana" },
    ]);
    const lines = csv.trim().split("\r\n");
    expect(lines[1]!.startsWith('"Zoé"')).toBe(true);
    expect(lines[2]!.startsWith('"Ana"')).toBe(true);
  });
});
