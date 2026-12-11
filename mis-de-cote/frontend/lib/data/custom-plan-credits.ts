// Module « Crédits d'enrichissement » du forfait sur mesure, retiré de
// frontend/lib/data/custom-plan.ts (CUSTOM_MODULES) le 11/12/2026 : aucun fournisseur
// d'e-mails et de téléphones n'est encore branché. Le remettre en tête de CUSTOM_MODULES.
// Retirés aussi : la ligne « N crédits d'enrichissement/mois » des forfaits
// (pricing-strategy.ts : 200, 1 000, 5 000) et « N crédits · » dans checkout/plan-picker.tsx.

import type { CustomModule } from "../../../../frontend/lib/data/custom-plan";

const off = (label = "Non") => ({ value: 0, label, price: 0 });

export const CREDITS_MODULE: CustomModule = {
  id: "credits",
  label: "Crédits d'enrichissement",
  hint: "Emails, téléphones et données entreprises retrouvés pour vos leads.",
  group: "prospection",
  kind: "steps",
  unit: "crédits / mois",
  better: "higher",
  defaultIndex: 2,
  options: [
    off("0"),
    { value: 200, label: "200", price: 2.5 },
    { value: 500, label: "500", price: 5.5 },
    { value: 1000, label: "1 000", price: 10 },
    { value: 2500, label: "2 500", price: 22 },
    { value: 5000, label: "5 000", price: 40 },
  ],
};
