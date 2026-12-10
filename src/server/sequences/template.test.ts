// src/server/sequences/template.test.ts

import { describe, expect, it, test } from "vitest";

import {
  emailStepsProblem,
  prospectTemplateValues,
  renderTemplate,
  TemplateError,
} from "./template";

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

describe("valeurs du prospect et contrôle avant inscription", () => {
  const steps = [
    {
      position: 0,
      type: "email",
      subject: "Question pour {{entreprise}}",
      body: "Bonjour {{prenom}},\n\n{{signature}}",
    },
    { position: 1, type: "linkedin", subject: null, body: "Bonjour {{nom}}" },
  ];

  test("prénom = premier mot, nom = la suite", () => {
    expect(
      prospectTemplateValues({ name: " Ana  De Souza ", companyName: "Acme", title: null }, "Paul"),
    ).toEqual({
      prenom: "Ana",
      nom: "De Souza",
      entreprise: "Acme",
      poste: null,
      signature: "Paul",
    });
  });

  test("prospect complet : aucun problème (LinkedIn non contrôlé)", () => {
    const values = prospectTemplateValues({ name: "Ana", companyName: "Acme", title: "" }, "Paul");
    expect(emailStepsProblem(steps, values)).toBeNull();
  });

  test.each([
    [{ name: "", companyName: "Acme", title: "" }, "Paul", "{{prenom}}"],
    [{ name: "Ana", companyName: null, title: "" }, "Paul", "{{entreprise}}"],
    [{ name: "Ana", companyName: "Acme", title: "" }, "", "{{signature}}"],
  ])("refus explicite : %o", (prospect, signature, variable) => {
    const problem = emailStepsProblem(steps, prospectTemplateValues(prospect, signature));
    expect(problem).toContain("Étape 1");
    expect(problem).toContain(variable);
  });
});
