// src/server/sequences/template.test.ts

import { describe, expect, it } from "vitest";

import { renderTemplate, TemplateError } from "./template";

const values = {
  prenom: "Claire",
  nom: "Martin",
  entreprise: "Acme",
  poste: "DAF",
  signature: "Paul\nSonavit",
};

describe("renderTemplate", () => {
  it("remplace toutes les variables autorisées, espaces tolérés", () => {
    expect(
      renderTemplate(
        "Bonjour {{prenom}} {{ nom }}, {{poste}} chez {{entreprise}}.\n{{signature}}",
        values,
      ),
    ).toBe("Bonjour Claire Martin, DAF chez Acme.\nPaul\nSonavit");
  });

  it("refuse une valeur manquante ou vide", () => {
    expect(() => renderTemplate("Bonjour {{prenom}}", { prenom: "  " })).toThrow(TemplateError);
    expect(() => renderTemplate("Bonjour {{prenom}}", {})).toThrow(
      "Valeur manquante pour {{prenom}}.",
    );
  });

  it("refuse une variable inconnue", () => {
    expect(() => renderTemplate("Bonjour {{firstName}}", values)).toThrow(
      "Variable inconnue : {{firstName}}.",
    );
  });

  it("refuse des accolades orphelines", () => {
    expect(() => renderTemplate("Bonjour {{prenom", values)).toThrow(TemplateError);
  });

  it("n'interprète pas une valeur contenant des accolades", () => {
    expect(renderTemplate("{{prenom}}", { prenom: "{{signature}}" })).toBe("{{signature}}");
  });

  it("laisse un texte sans variable intact", () => {
    expect(renderTemplate("Rien à remplacer.", {})).toBe("Rien à remplacer.");
  });
});
