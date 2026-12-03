// src/server/onboarding/onboarding.server.ts

import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { getCurrentUser } from "../auth/session.server";
import { sealSecret } from "../crypto/secret-box.server";
import { userApiKeys, userProfiles } from "../db/auth-schema";
import { withUser, type UserTransaction } from "../db/with-user.server";
import { isSameOriginRequest } from "../http/web.server";
import { keyHint } from "./key-hint.server";

export const ONBOARDING_PROVIDERS = [
  "Anthropic",
  "OpenAI",
  "Google Gemini",
  "Groq",
  "Mistral AI",
  "Perplexity",
  "DeepSeek",
] as const;

export type OnboardingProvider = (typeof ONBOARDING_PROVIDERS)[number];

const shortAnswer = z.string().trim().max(120).nullish();
const longAnswer = z.string().trim().max(2000).nullish();
const apiKeyValue = z
  .string()
  .trim()
  .regex(/^[\x21-\x7E]{8,512}$/);

const OnboardingAnswers = z.strictObject({
  role: shortAnswer,
  icp: longAnswer,
  channel: shortAnswer,
  sector: shortAnswer,
  goal: shortAnswer,
  tone: shortAnswer,
  value: longAnswer,
  objections: longAnswer,
});

const OnboardingApiKeys = z.strictObject(
  Object.fromEntries(
    ONBOARDING_PROVIDERS.map((provider) => [provider, apiKeyValue.optional()]),
  ) as Record<OnboardingProvider, z.ZodOptional<typeof apiKeyValue>>,
);

const SaveOnboardingInput = z.strictObject({
  answers: OnboardingAnswers,
  apiKeys: OnboardingApiKeys.optional(),
  outcome: z.enum(["completed", "skipped"]),
});

const DeleteApiKeyInput = z.strictObject({
  provider: z.enum(ONBOARDING_PROVIDERS),
});

const SaveApiKeyInput = z.strictObject({
  provider: z.enum(ONBOARDING_PROVIDERS),
  apiKey: apiKeyValue,
});

export type OnboardingAnswers = z.infer<typeof OnboardingAnswers>;
export type SaveApiKeyInput = z.infer<typeof SaveApiKeyInput>;
export type SaveOnboardingInput = z.infer<typeof SaveOnboardingInput>;
export type DeleteApiKeyInput = z.infer<typeof DeleteApiKeyInput>;

export type OnboardingProfile = {
  role: string | null;
  icp: string | null;
  channel: string | null;
  sector: string | null;
  goal: string | null;
  tone: string | null;
  value: string | null;
  objections: string | null;
};

/** Ce que le navigateur peut savoir d'une clé enregistrée : jamais la clé. */
export type ApiKeySummary = { provider: string; last4: string };

export type OnboardingState = {
  profile: OnboardingProfile | null;
  done: boolean;
  keys: ApiKeySummary[];
};

function parseOrRefuse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Réponses du questionnaire invalides.");
  return result.data;
}

export function parseSaveOnboarding(data: unknown): SaveOnboardingInput {
  return parseOrRefuse(SaveOnboardingInput, data);
}

export function parseSaveApiKey(data: unknown): SaveApiKeyInput {
  const result = SaveApiKeyInput.safeParse(data);
  if (!result.success) throw new Error("Clé API invalide.");
  return result.data;
}

export function parseDeleteApiKey(data: unknown): DeleteApiKeyInput {
  return parseOrRefuse(DeleteApiKeyInput, data);
}

async function requireUser(request: Request, write: boolean) {
  if (write && !isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");
  return user;
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const code =
      error instanceof Error &&
      error.cause &&
      typeof error.cause === "object" &&
      "code" in error.cause
        ? String(error.cause.code)
        : "inconnu";
    const kind = error instanceof Error ? error.constructor.name : typeof error;
    console.error(`Questionnaire : échec (${kind}, code ${code}).`);
    throw new Error("L'enregistrement a échoué.");
  }
}

function readKeys(tx: UserTransaction, userId: string): Promise<ApiKeySummary[]> {
  return tx
    .select({ provider: userApiKeys.provider, last4: userApiKeys.last4 })
    .from(userApiKeys)
    .where(eq(userApiKeys.userId, userId))
    .orderBy(asc(userApiKeys.provider));
}

async function readState(tx: UserTransaction, userId: string): Promise<OnboardingState> {
  const [row] = await tx
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);
  const keys = await readKeys(tx, userId);

  if (!row) return { profile: null, done: false, keys };
  return {
    profile: {
      role: row.role,
      icp: row.icp,
      channel: row.channel,
      sector: row.sector,
      goal: row.goal,
      tone: row.tone,
      value: row.valueProposition,
      objections: row.objections,
    },
    done: row.completedAt !== null || row.skippedAt !== null,
    keys,
  };
}

function answerColumns(answers: OnboardingAnswers) {
  const columns: Partial<typeof userProfiles.$inferInsert> = {};
  const assign = <K extends keyof typeof columns>(column: K, value: string | null | undefined) => {
    if (value !== undefined) columns[column] = (value || null) as (typeof columns)[K];
  };
  assign("role", answers.role);
  assign("icp", answers.icp);
  assign("channel", answers.channel);
  assign("sector", answers.sector);
  assign("goal", answers.goal);
  assign("tone", answers.tone);
  assign("valueProposition", answers.value);
  assign("objections", answers.objections);
  return columns;
}

export async function getOnboardingForRequest(request: Request): Promise<OnboardingState> {
  const user = await requireUser(request, false);
  return guarded(() => withUser(user.id, (tx) => readState(tx, user.id)));
}

export async function saveOnboardingForRequest(
  request: Request,
  data: SaveOnboardingInput,
): Promise<OnboardingState> {
  const user = await requireUser(request, true);
  const now = new Date();
  const changes = {
    ...answerColumns(data.answers),
    ...(data.outcome === "completed" ? { completedAt: now } : { skippedAt: now }),
    updatedAt: now,
  };

  return guarded(() => {
    const sealedKeys = Object.entries(data.apiKeys ?? {}).flatMap(([provider, key]) =>
      key
        ? [
            {
              userId: user.id,
              provider,
              encryptedKey: sealSecret(key, `${user.id}:${provider}`),
              last4: keyHint(key),
              updatedAt: now,
            },
          ]
        : [],
    );
    return withUser(user.id, async (tx) => {
      await tx
        .insert(userProfiles)
        .values({ userId: user.id, ...changes })
        .onConflictDoUpdate({ target: userProfiles.userId, set: changes });
      for (const sealed of sealedKeys) {
        await tx
          .insert(userApiKeys)
          .values(sealed)
          .onConflictDoUpdate({
            target: [userApiKeys.userId, userApiKeys.provider],
            set: { encryptedKey: sealed.encryptedKey, last4: sealed.last4, updatedAt: now },
          });
      }
      return readState(tx, user.id);
    });
  });
}

export async function listApiKeysForRequest(request: Request): Promise<ApiKeySummary[]> {
  // Lecture en POST : le navigateur envoie alors l'en-tête Origin, qu'on vérifie.
  const user = await requireUser(request, true);
  return guarded(() => withUser(user.id, (tx) => readKeys(tx, user.id)));
}

/** Enregistre (chiffrée) la clé d'un fournisseur, depuis les Paramètres. */
export async function saveApiKeyForRequest(
  request: Request,
  data: SaveApiKeyInput,
): Promise<OnboardingState> {
  const user = await requireUser(request, true);
  const now = new Date();
  return guarded(() => {
    const sealed = {
      userId: user.id,
      provider: data.provider,
      encryptedKey: sealSecret(data.apiKey, `${user.id}:${data.provider}`),
      last4: keyHint(data.apiKey),
      updatedAt: now,
    };
    return withUser(user.id, async (tx) => {
      await tx
        .insert(userApiKeys)
        .values(sealed)
        .onConflictDoUpdate({
          target: [userApiKeys.userId, userApiKeys.provider],
          set: { encryptedKey: sealed.encryptedKey, last4: sealed.last4, updatedAt: now },
        });
      return readState(tx, user.id);
    });
  });
}

export async function deleteApiKeyForRequest(
  request: Request,
  data: DeleteApiKeyInput,
): Promise<OnboardingState> {
  const user = await requireUser(request, true);
  return guarded(() =>
    withUser(user.id, async (tx) => {
      await tx
        .delete(userApiKeys)
        .where(and(eq(userApiKeys.userId, user.id), eq(userApiKeys.provider, data.provider)));
      return readState(tx, user.id);
    }),
  );
}
