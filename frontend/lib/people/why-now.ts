// frontend/lib/people/why-now.ts

import type { WhyNowSignal } from "@shared/domain/why-now";

export function formatSignalDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Prompt pré-rempli pour l'assistant : l'entreprise et un fait public, aucun nom de personne. */
export function buildHookPrompt(company: string, signal: WhyNowSignal): string {
  return [
    `Rédige une accroche d'e-mail de prospection (3 phrases maximum) pour l'entreprise ${company}.`,
    `Fait public récent : ${signal.label}, publié le ${formatSignalDate(signal.date)}. ${signal.summary}`,
    `Source officielle : ${signal.url}`,
    "Reste factuel : n'invente rien au-delà de ce fait, ton simple et poli, en français.",
  ].join("\n");
}
