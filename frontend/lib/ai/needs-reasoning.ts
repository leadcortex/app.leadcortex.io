// frontend/lib/ai/needs-reasoning.ts
// Décide seul si une demande mérite une réflexion avant la réponse :
// pas pour « Bonjour » ou une question simple, oui pour une analyse, un plan, du code…

const DEEP_WORDS = [
  "analys",
  "compar",
  "plan",
  "stratég",
  "pourquoi",
  "explique",
  "calcul",
  "estime",
  "prior",
  "classe",
  "optimis",
  "diagnost",
  "synthè",
  "résum",
  "évalue",
  "recommand",
  "fonction",
  "code",
  "script",
  "requête",
  "sql",
  "algorithm",
  "formule",
  "débug",
  "erreur",
  "étape par étape",
];

const CODE_WORDS =
  /\b(fonction|code|script|requête|sql|typescript|javascript|python|regex|api|json|algorithm\w*)\b/i;

export function needsReasoning(prompt: string, attachmentCount = 0): boolean {
  const text = prompt.toLowerCase().trim();
  if (!text) return attachmentCount > 0;
  if (attachmentCount > 0) return true;
  if (text.length > 160) return true;
  if ((text.match(/\?/g) ?? []).length >= 2) return true;
  return DEEP_WORDS.some((w) => text.includes(w));
}

/** La demande porte-t-elle sur du code ? La réflexion peut alors en esquisser. */
export function asksForCode(prompt: string): boolean {
  return CODE_WORDS.test(prompt);
}
