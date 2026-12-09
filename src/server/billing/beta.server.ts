// src/server/billing/beta.server.ts
//
// Bêta gratuite : un seul réglage serveur, BETA_MODE=true (+ BETA_END_DATE ISO optionnelle).
// Pendant la bêta, tout compte connecté a l'accès complet (access.server.ts) sans faux
// abonnement en base, et le paiement est fermé (stripe.server.ts). À la fin (BETA_MODE
// retiré ou date passée), chacun repasse au flux normal : rien n'est effacé.
// Les comptes créés pendant la bêta sont marqués « membre fondateur » (users.founder_since).

export const BETA_CLOSED_MESSAGE = "Bêta gratuite : les paiements ouvriront après la bêta.";

/** Plafond IA quotidien par compte pendant la bêta (protège la clé serveur AI_API_KEY). */
export const BETA_AI_DAILY_DEFAULT = 30;

/** Fin de bêta configurée ; null si aucune date ou date illisible. */
export function betaEndDate(env: NodeJS.ProcessEnv = process.env): Date | null {
  const raw = env.BETA_END_DATE?.trim();
  if (!raw) return null;
  const end = new Date(raw);
  return Number.isNaN(end.getTime()) ? null : end;
}

export function isBetaActive(env: NodeJS.ProcessEnv = process.env, now = Date.now()): boolean {
  if (env.BETA_MODE?.trim().toLowerCase() !== "true") return false;
  if (!env.BETA_END_DATE?.trim()) return true;
  const end = betaEndDate(env);
  // Date illisible : bêta fermée plutôt qu'ouverte sans fin.
  return end !== null && now < end.getTime();
}

export function betaAiDailyLimit(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.BETA_AI_DAILY_LIMIT?.trim());
  return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : BETA_AI_DAILY_DEFAULT;
}

/** Ce que l'interface peut savoir de la bêta : rien de secret. */
export function betaInfo(env: NodeJS.ProcessEnv = process.env): { endsAt: string | null } | null {
  return isBetaActive(env) ? { endsAt: betaEndDate(env)?.toISOString() ?? null } : null;
}
