// src/server/billing/access.server.ts
//
// Garde « pas d'utilisation sans paiement » : décidé côté serveur, à partir de
// la table subscriptions que seul le webhook Stripe signé met à jour.
// Règle : accès si un abonnement est « trialing », « active » ou « past_due »
// (Stripe relance la carte ; réglez le dashboard pour résilier après les
// relances) ET que sa fin de période n'est pas dépassée de plus de 3 jours
// (garde-fou si un webhook se perd). Ou un accès offert en cours (complimentary.server.ts).
// Ou la bêta gratuite en cours (beta.server.ts).

import { eq } from "drizzle-orm";

import { subscriptions } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isBetaActive } from "./beta.server";
import { complimentaryUntil } from "./complimentary.server";
import { stripeKey } from "./stripe.server";

export const PAID_STATUSES = ["trialing", "active", "past_due"];
const GRACE_MS = 3 * 86_400_000;

export const PAYMENT_REQUIRED_MESSAGE =
  "Abonnement requis : choisissez une formule dans Paramètres → Facturation.";

export class PaymentRequiredError extends Error {
  readonly status = 402;
  constructor() {
    super(PAYMENT_REQUIRED_MESSAGE);
  }
}

type Row = { status: string; periodEnd: Date | null; trialEnd: Date | null };

export function grantsAccess(row: Row, now = Date.now()): boolean {
  if (!PAID_STATUSES.includes(row.status)) return false;
  const end = row.periodEnd ?? row.trialEnd;
  return !end || end.getTime() + GRACE_MS > now;
}

export async function hasPaidAccess(userId: string): Promise<boolean> {
  // Bêta gratuite : accès complet pour tout compte connecté, sans écrire d'abonnement.
  if (isBetaActive()) return true;
  // Sans Stripe configuré : ouvert en dev/test, fermé en production (sauf accès offert).
  const key = stripeKey();
  if (!key && process.env.NODE_ENV !== "production") return true;
  // Accès offert par l'admin : ouvert, avec ou sans Stripe.
  if (await complimentaryUntil(userId)) return true;
  if (!key) return false;
  const rows = await withUser(userId, (tx) =>
    tx
      .select({
        status: subscriptions.status,
        periodEnd: subscriptions.periodEnd,
        trialEnd: subscriptions.trialEnd,
      })
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId)),
  );
  return rows.some((row) => grantsAccess(row));
}

export async function assertPaidAccess(userId: string): Promise<void> {
  if (!(await hasPaidAccess(userId))) throw new PaymentRequiredError();
}
