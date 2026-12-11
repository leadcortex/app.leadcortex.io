// src/server/sequences/generate-sequence.server.ts

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import type { UserPreferences } from "../account/preferences.server";
import { loadUserData } from "../assistant/assistant.server";
import { getCurrentUser } from "../auth/session.server";
import { prospects } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { consumeAiQuota } from "../security/ai-quota.server";
import {
  generateSequenceWithAi,
  type ProspectContext,
  type SequenceContext,
} from "./sequence-ai.server";

export const GenerateSequenceInput = z.object({
  prompt: z.string().min(3).max(2000),
  audience: z.string().max(200).optional(),
  tone: z.string().max(50).optional(),
  stepCount: z.number().int().min(2).max(8).optional(),
  /** Prospect précis (facultatif) : ses données professionnelles et son signal nourrissent le prompt. */
  prospectId: z.uuid().optional(),
});

export type GenerateSequenceInput = z.infer<typeof GenerateSequenceInput>;

/** Clés, profil expéditeur et prospect de l'utilisateur ; le prospect doit lui appartenir. */
export async function loadSequenceContext(
  userId: string,
  prospectId?: string,
): Promise<SequenceContext> {
  const { keys, profile } = await loadUserData(userId);
  const preferences = (profile?.preferences ?? {}) as UserPreferences;

  let prospect: ProspectContext | undefined;
  if (prospectId) {
    const [row] = await withUser(userId, (tx) =>
      tx
        .select({
          title: prospects.title,
          company: prospects.companyName,
          industry: prospects.industry,
          location: prospects.location,
          signal: prospects.signal,
          enrichment: prospects.enrichmentData,
        })
        .from(prospects)
        .where(
          and(
            eq(prospects.id, prospectId),
            eq(prospects.userId, userId),
            isNull(prospects.deletedAt),
          ),
        )
        .limit(1),
    );
    if (!row) throw new Error("Prospect introuvable.");
    const { enrichment, ...rest } = row;
    prospect = {
      ...rest,
      // Secteur saisi d'abord, sinon celui du registre public.
      industry: rest.industry || enrichment?.sector,
      companySize: enrichment?.companySize,
      technologies: enrichment?.technologies,
    };
  }

  return {
    keys,
    sender: {
      role: profile?.role,
      sector: profile?.sector,
      offer: profile?.valueProposition,
      target: profile?.icp,
      tone: profile?.tone,
      objections: profile?.objections,
      hasSignature: !!preferences.messaging?.signature?.trim(),
    },
    prospect,
  };
}

export async function generateSequenceForRequest(request: Request, data: GenerateSequenceInput) {
  if (!isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");

  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");

  // Comprend assertPaidAccess : sans abonnement, PaymentRequiredError.
  const retryAfter = await consumeAiQuota(user.id);
  if (retryAfter !== null) {
    throw new Error(
      retryAfter <= 120
        ? `Trop de générations. Réessayez dans ${retryAfter} s.`
        : "Limite de générations atteinte. Réessayez plus tard.",
    );
  }

  const { prospectId, ...input } = data;
  return generateSequenceWithAi(input, await loadSequenceContext(user.id, prospectId));
}
