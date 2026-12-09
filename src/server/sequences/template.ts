// src/server/sequences/template.ts
//
// Variables des messages de séquence. Fonctions pures : servent à la
// validation de la sortie de l'IA et, à l'envoi, au remplissage du texte.

export const TEMPLATE_VARIABLES = ["prenom", "nom", "entreprise", "poste", "signature"] as const;
export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];
export type TemplateValues = Partial<Record<TemplateVariable, string | null | undefined>>;

export const VARIABLE_PATTERN = /\{\{\s*([^{}]*?)\s*\}\}/g;

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateError";
  }
}

const isVariable = (name: string): name is TemplateVariable =>
  (TEMPLATE_VARIABLES as readonly string[]).includes(name);

/**
 * Remplace {{prenom}}, {{nom}}, {{entreprise}}, {{poste}}, {{signature}}.
 * Variable inconnue, valeur vide ou accolades orphelines : TemplateError,
 * pour qu'aucun « {{prenom}} » ne parte tel quel.
 */
export function renderTemplate(text: string, values: TemplateValues): string {
  const unknown = new Set<string>();
  const missing = new Set<string>();
  for (const [, name] of text.matchAll(VARIABLE_PATTERN)) {
    if (!isVariable(name)) unknown.add(name);
    else if (!values[name]?.trim()) missing.add(name);
  }
  if (unknown.size) {
    throw new TemplateError(
      `Variable inconnue : ${[...unknown].map((n) => `{{${n}}}`).join(", ")}.`,
    );
  }
  if (missing.size) {
    throw new TemplateError(
      `Valeur manquante pour ${[...missing].map((n) => `{{${n}}}`).join(", ")}.`,
    );
  }
  if (/\{\{|\}\}/.test(text.replace(VARIABLE_PATTERN, ""))) {
    throw new TemplateError("Accolades {{ }} mal fermées dans le message.");
  }
  // Remplacement en une passe : une valeur contenant « {{...}} » n'est pas réinterprétée.
  return text.replace(VARIABLE_PATTERN, (_, name: TemplateVariable) => values[name]!.trim());
}

/** Valeurs d'un prospect : prénom = premier mot du nom, nom = la suite. */
export function prospectTemplateValues(
  prospect: { name: string | null; companyName: string | null; title: string | null },
  signature: string | null | undefined,
): TemplateValues {
  const [prenom = "", ...rest] = (prospect.name ?? "").trim().split(/\s+/);
  return {
    prenom,
    nom: rest.join(" "),
    entreprise: prospect.companyName,
    poste: prospect.title,
    signature,
  };
}

/** Première raison qui empêche d'envoyer les e-mails de la séquence à ce prospect, sinon null. */
export function emailStepsProblem(
  steps: { position: number; type: string; subject: string | null; body: string }[],
  values: TemplateValues,
): string | null {
  for (const step of steps) {
    if (step.type !== "email") continue;
    try {
      renderTemplate(step.subject ?? "", values);
      renderTemplate(step.body, values);
    } catch (error) {
      if (error instanceof TemplateError) return `Étape ${step.position + 1} : ${error.message}`;
      throw error;
    }
  }
  return null;
}
