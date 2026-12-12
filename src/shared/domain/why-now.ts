// src/shared/domain/why-now.ts
//
// « Pourquoi maintenant » : signaux publics (SIRENE, BODACC) sur les entreprises
// des prospects. Un SIREN n'est relié à une entreprise qu'après confirmation.

import { z } from "zod";

const companyName = z.string().trim().min(1).max(200);

export const companyNameSchema = z.strictObject({ companyName });

export const setCompanySirenSchema = z.strictObject({
  companyName,
  // null : « aucune de ces entreprises », on ne cherche plus de signal.
  siren: z
    .string()
    .regex(/^\d{9}$/)
    .nullable(),
});

export type MatchStatus = "confirmed" | "none" | "unmatched";

export type WhyNowCompany = {
  name: string;
  prospectIds: string[];
  siren: string | null;
  status: MatchStatus;
};

export type SirenCandidate = {
  siren: string;
  name: string;
  city: string;
  postalCode: string;
  active: boolean;
  createdOn: string | null;
  /** Tranche d'effectif INSEE, ex. « 10-19 salariés ». */
  size: string | null;
  /** Section NAF et code, ex. « Information et communication (NAF 62.01Z) ». */
  sector: string | null;
};

export const SIGNAL_KINDS = [
  "procedure",
  "radiation",
  "cession",
  "capital",
  "siege",
  "dirigeants",
  "activite",
  "nom",
  "comptes",
  "modification",
  "immatriculation",
  "creation",
  "fermeture",
] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

export type WhyNowSignal = {
  kind: SignalKind;
  label: string;
  date: string; // AAAA-MM-JJ
  summary: string;
  url: string;
};

export type CompanySignals = {
  siren: string;
  name: string;
  active: boolean;
  /** Raison de ne pas relancer comme d'habitude (cessation, procédure collective). */
  alert: string | null;
  /** L'entreprise a demandé à ne pas recevoir de prospection (diffusion SIRENE). */
  optOutProspecting: boolean;
  signals: WhyNowSignal[];
  /** Fiche officielle de l'entreprise. */
  url: string;
};
