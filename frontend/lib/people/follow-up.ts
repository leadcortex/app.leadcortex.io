// frontend/lib/people/follow-up.ts

import type { Lead } from "@/lib/data/mock-data";

/** Relance prévue aujourd'hui ou en retard (heure locale). */
export function isDueForFollowUp(lead: Pick<Lead, "nextFollowUpAt">, now = new Date()): boolean {
  if (!lead.nextFollowUpAt) return false;
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);
  return new Date(lead.nextFollowUpAt).getTime() <= endOfDay.getTime();
}

/** Date du champ <input type="date"> (AAAA-MM-JJ, jour local) vers ISO à 9 h locale. */
export function dateInputToIso(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 9, 0, 0).toISOString();
}

export function isoToDateInput(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatFollowUp(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(date) - day(now)) / 86_400_000);
  if (diff === 0) return "Aujourd'hui";
  if (diff === 1) return "Demain";
  if (diff < 0) return `En retard de ${-diff} j`;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
