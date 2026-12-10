// src/server/account/privacy.server.ts

import { eq, getTableColumns } from "drizzle-orm";
import { z } from "zod";

import { getCurrentUser, listSignInMethods } from "../auth/session.server";
import { cancelSubscriptionsNow } from "../billing/stripe.server";
import {
  companies,
  companySirens,
  complimentaryAccess,
  deals,
  leadListItems,
  leadLists,
  mailAccounts,
  prospectActivities,
  prospects,
  sequenceEnrollments,
  sequenceOptOuts,
  sequenceSends,
  sequenceSteps,
  sequences,
  subscriptions,
  tasks,
  userApiKeys,
  userProfiles,
  users,
} from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";

// Les jetons et clés chiffrés ne sortent jamais, même vers leur propriétaire.
const {
  accessTokenEncrypted: _access,
  refreshTokenEncrypted: _refresh,
  ...mailAccountColumns
} = getTableColumns(mailAccounts);

/** Toutes les données de l'utilisateur (droit d'accès et portabilité, RGPD art. 15 et 20). */
export async function exportUserData(userId: string) {
  const data = await withUser(userId, async (tx) => ({
    user: (await tx.select().from(users).where(eq(users.id, userId)))[0] ?? null,
    profile:
      (await tx.select().from(userProfiles).where(eq(userProfiles.userId, userId)))[0] ?? null,
    prospects: await tx.select().from(prospects).where(eq(prospects.userId, userId)),
    prospectActivities: await tx
      .select()
      .from(prospectActivities)
      .where(eq(prospectActivities.userId, userId)),
    leadLists: await tx.select().from(leadLists).where(eq(leadLists.userId, userId)),
    leadListItems: await tx.select().from(leadListItems).where(eq(leadListItems.userId, userId)),
    companies: await tx.select().from(companies).where(eq(companies.userId, userId)),
    companySirens: await tx.select().from(companySirens).where(eq(companySirens.userId, userId)),
    tasks: await tx.select().from(tasks).where(eq(tasks.userId, userId)),
    deals: await tx.select().from(deals).where(eq(deals.userId, userId)),
    sequences: await tx.select().from(sequences).where(eq(sequences.userId, userId)),
    sequenceSteps: await tx.select().from(sequenceSteps).where(eq(sequenceSteps.userId, userId)),
    sequenceEnrollments: await tx
      .select()
      .from(sequenceEnrollments)
      .where(eq(sequenceEnrollments.userId, userId)),
    sequenceSends: await tx.select().from(sequenceSends).where(eq(sequenceSends.userId, userId)),
    sequenceOptOuts: await tx
      .select()
      .from(sequenceOptOuts)
      .where(eq(sequenceOptOuts.userId, userId)),
    mailAccounts: await tx
      .select(mailAccountColumns)
      .from(mailAccounts)
      .where(eq(mailAccounts.userId, userId)),
    apiKeys: await tx
      .select({
        provider: userApiKeys.provider,
        last4: userApiKeys.last4,
        updatedAt: userApiKeys.updatedAt,
      })
      .from(userApiKeys)
      .where(eq(userApiKeys.userId, userId)),
    subscriptions: await tx.select().from(subscriptions).where(eq(subscriptions.userId, userId)),
    // Sans granted_by : identifiant de l'admin, non lisible par lc_app.
    complimentaryAccess: await tx
      .select({
        until: complimentaryAccess.until,
        reason: complimentaryAccess.reason,
        createdAt: complimentaryAccess.createdAt,
      })
      .from(complimentaryAccess)
      .where(eq(complimentaryAccess.userId, userId)),
  }));
  // Hors transaction : auth_accounts n'est lisible que par le module d'authentification.
  const signInMethods = await listSignInMethods(userId);
  return { exportedAt: new Date().toISOString(), ...data, signInMethods };
}

/**
 * Suppression définitive du compte (RGPD art. 17). Toutes les tables suivent
 * par ON DELETE CASCADE, jetons et clés chiffrés compris, ainsi que les
 * sessions : l'utilisateur est déconnecté partout. À appeler après la
 * résiliation Stripe (agent paiement).
 */
export async function deleteUserAccount(userId: string): Promise<void> {
  const deleted = await withUser(userId, (tx) =>
    tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id }),
  );
  if (deleted.length !== 1) throw new Error("Compte introuvable.");
}

const DeleteAccountInput = z.strictObject({ confirm: z.literal("SUPPRIMER") });

export function parseDeleteAccount(data: unknown): z.infer<typeof DeleteAccountInput> {
  const result = DeleteAccountInput.safeParse(data);
  if (!result.success) throw new Error("Confirmation de suppression manquante.");
  return result.data;
}

async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

/** Fichier JSON prêt à télécharger. */
export async function exportUserDataForRequest(request: Request): Promise<string> {
  // Pas une écriture, mais l'export est sensible : même origine exigée aussi.
  const user = await requireUser(request, true);
  return JSON.stringify(await exportUserData(user.id), null, 2);
}

export async function deleteAccountForRequest(request: Request): Promise<{ deleted: true }> {
  const user = await requireUser(request, true);
  // Résilier chez Stripe d'abord : si Stripe échoue, l'erreur part et rien n'est supprimé.
  await cancelSubscriptionsNow(user.id);
  await deleteUserAccount(user.id);
  return { deleted: true };
}
