// src/server/account/preferences.server.ts

import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { getCurrentUser } from "../auth/session.server";
import { userProfiles } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";

// Seulement l'essentiel métier qui doit suivre l'utilisateur d'un appareil à
// l'autre. Les réglages visuels (thème, largeurs, positions) restent dans le
// navigateur. Le ciblage libre (ICP, secteur, ton) vit déjà dans user_profiles.
export const MAX_PREFERENCES_BYTES = 16_384;

const label = z.string().trim().min(1).max(120);
const labels = z.array(label).max(30);
const identifier = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i);
const roleModel = z.strictObject({ model: identifier.optional(), effort: identifier.optional() });

const Targeting = z.strictObject({
  sectors: labels.optional(),
  regions: labels.optional(),
  jobTitles: labels.optional(),
  companySizes: z
    .array(z.enum(["1-10", "11-50", "51-200", "201-1000", "1000+"]))
    .max(5)
    .optional(),
});

const Messaging = z.strictObject({
  language: z.enum(["fr", "en"]).optional(),
  signature: z.string().max(1000).optional(),
  // Fuseau des envois programmés (nom IANA, ex. Europe/Paris).
  timezone: z
    .string()
    .regex(/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/)
    .max(64)
    .optional(),
  // Plafond d'e-mails de séquence par jour (défaut 50, voir sending-rules.ts).
  dailySendLimit: z.number().int().min(1).max(100).optional(),
});

const Assistant = z.strictObject({
  source: z.enum(["app", "user-key"]).optional(),
  research: identifier.optional(),
  work: identifier.optional(),
  single: z.boolean().optional(),
  models: z.strictObject({ research: roleModel.optional(), work: roleModel.optional() }).optional(),
});

const ConsentKey = z.enum(["productEmails", "marketingEmails"]);

// Ce que le client envoie : un ou plusieurs blocs, chacun remplacé en entier.
const PreferencesPatch = z.strictObject({
  targeting: Targeting.optional(),
  messaging: Messaging.optional(),
  assistant: Assistant.optional(),
  consents: z.partialRecord(ConsentKey, z.boolean()).optional(),
});

export type PreferencesPatch = z.infer<typeof PreferencesPatch>;
export type UserPreferences = Omit<PreferencesPatch, "consents"> & {
  consents?: Partial<Record<z.infer<typeof ConsentKey>, { granted: boolean; at: string }>>;
};

export function parsePreferencesPatch(data: unknown): PreferencesPatch {
  if (JSON.stringify(data ?? null).length > MAX_PREFERENCES_BYTES) {
    throw new Error("Préférences trop volumineuses.");
  }
  const result = PreferencesPatch.safeParse(data);
  if (!result.success) throw new Error("Préférences invalides.");
  return result.data;
}

async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

export async function getPreferencesForRequest(request: Request): Promise<UserPreferences> {
  const user = await requireUser(request, false);
  const [row] = await withUser(user.id, (tx) =>
    tx
      .select({ preferences: userProfiles.preferences })
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1),
  );
  return (row?.preferences ?? {}) as UserPreferences;
}

export async function updatePreferencesForRequest(
  request: Request,
  patch: PreferencesPatch,
): Promise<UserPreferences> {
  const user = await requireUser(request, true);
  const now = new Date();
  // Preuve de consentement : la date est posée par le serveur, jamais par le client.
  const { consents, ...sections } = patch;
  const stored: UserPreferences = { ...sections };
  if (consents) {
    stored.consents = Object.fromEntries(
      Object.entries(consents).map(([key, granted]) => [key, { granted, at: now.toISOString() }]),
    );
  }

  const [row] = await withUser(user.id, (tx) =>
    tx
      .insert(userProfiles)
      .values({ userId: user.id, preferences: stored, updatedAt: now })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          // Fusion des blocs de premier niveau ; consents fusionné clé par clé.
          preferences: sql`(${userProfiles.preferences} || excluded.preferences) || jsonb_build_object('consents', coalesce(${userProfiles.preferences} -> 'consents', '{}'::jsonb) || coalesce(excluded.preferences -> 'consents', '{}'::jsonb))`,
          updatedAt: now,
        },
      })
      .returning({ preferences: userProfiles.preferences }),
  );
  return row!.preferences as UserPreferences;
}
