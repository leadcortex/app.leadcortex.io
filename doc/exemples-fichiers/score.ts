// Score d'un lead : signal d'intention, taille, fraîcheur du dernier contact.
type Lead = {
  employees: number;
  signal: "recrutement" | "levee" | "expansion" | null;
  lastTouchDays: number;
};

const SIGNAL_WEIGHT: Record<string, number> = {
  recrutement: 0.4,
  levee: 0.35,
  expansion: 0.25,
};

export function scoreLead(lead: Lead): number {
  const size = Math.min(1, lead.employees / 200);
  const signal = lead.signal ? SIGNAL_WEIGHT[lead.signal] : 0;
  const freshness = Math.max(0, 1 - lead.lastTouchDays / 30);
  return Math.round((size * 0.3 + signal * 0.5 + freshness * 0.2) * 100);
}
