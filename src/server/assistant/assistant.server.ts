// src/server/assistant/assistant.server.ts
//
// Assistant IA de Sonavit (POST /api/assistant), réponse en flux SSE :
//   data: {"delta":"..."}   morceau de texte
//   data: {"done":true}     fin
//   data: {"error":"..."}   erreur
//
// La clé utilisée est, dans l'ordre :
//   1. une clé de l'utilisateur (questionnaire d'arrivée ou Paramètres →
//      Capacités), stockée chiffrée dans user_api_keys ;
//   2. sinon la clé du serveur (AI_API_KEY + AI_PROVIDER, facultatives).
// Sans clé, l'assistant répond avec un message qui explique quoi faire.

import Anthropic from "@anthropic-ai/sdk";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamText, type ModelMessage } from "ai";
import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  attachedFilesSchema,
  sniffMediaType,
  type MediaType,
} from "../../shared/domain/attachments";

import { getCurrentUser } from "../auth/session.server";
import { openSecret } from "../crypto/secret-box.server";
import { userApiKeys, userProfiles } from "../db/auth-schema";
import { withUser } from "../db/with-user.server";
import { isSameOriginRequest, readLimitedBody } from "../http/web.server";
import { ONBOARDING_PROVIDERS, type OnboardingProvider } from "../onboarding/onboarding.server";
import { PaymentRequiredError } from "../billing/access.server";
import { consumeAiQuota } from "../security/ai-quota.server";
import { PROSPECTING_INSTRUCTIONS } from "./prospecting-instructions";

// Texte (400 Ko) + images et PDF en base64 (MAX_ATTACHMENTS_BYTES × 4/3).
const MAX_BODY_BYTES = 11_500_000;
const MAX_OUTPUT_TOKENS = 4_000;

type ProviderConfig =
  | { kind: "anthropic"; model: string }
  | { kind: "openai-compatible"; baseURL: string; model: string };

/** Fournisseurs pris en charge, du préféré au moins préféré quand plusieurs clés existent. */
export const ASSISTANT_PROVIDERS: Record<OnboardingProvider, ProviderConfig> = {
  // Sonnet par défaut : Opus coûte bien plus cher pour ce travail (séquences, agent).
  Anthropic: { kind: "anthropic", model: "claude-sonnet-5-5" },
  OpenAI: {
    kind: "openai-compatible",
    baseURL: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
  },
  "Google Gemini": {
    kind: "openai-compatible",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-flash-latest",
  },
  "Mistral AI": {
    kind: "openai-compatible",
    baseURL: "https://api.mistral.ai/v1",
    model: "mistral-small-latest",
  },
  Groq: {
    kind: "openai-compatible",
    baseURL: "https://api.groq.com/openai/v1",
    // Llama 3.3 70B retiré des offres gratuites Groq le 16/08/2026.
    model: "openai/gpt-oss-120b",
  },
  DeepSeek: {
    kind: "openai-compatible",
    baseURL: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  Perplexity: { kind: "openai-compatible", baseURL: "https://api.perplexity.ai", model: "sonar" },
};

export const NO_KEY_MESSAGE = [
  "Je ne peux pas encore répondre : aucune clé d'IA n'est enregistrée pour ton compte.",
  "**Étape 1.** Crée une clé gratuite sur **Google AI Studio** (aistudio.google.com, bouton « Get API key »). Une clé Anthropic, OpenAI ou Mistral marche aussi.",
  "**Étape 2.** Dans Sonavit, ouvre **Paramètres → Capacités → Clés API** et ajoute-la.",
  "Ta clé est chiffrée sur nos serveurs et n'est jamais renvoyée au navigateur.",
].join("\n\n");

const Text = (max: number) => z.string().max(max);

const AssistantRequest = z.object({
  prompt: Text(12_000),
  context: Text(500).optional().default(""),
  knowledgeContext: Text(20_000).optional().default(""),
  history: z
    .array(z.object({ role: z.string().max(20), text: Text(12_000).optional().default("") }))
    .max(12)
    .optional()
    .default([]),
  files: attachedFilesSchema(120_000).optional().default([]),
  /** Choix du menu des modèles. */
  brand: Text(20).optional().default(""),
  model: Text(60).optional().default(""),
});

export type AssistantRequest = z.infer<typeof AssistantRequest>;

export type Attachment = { name: string; mediaType: MediaType; data: string };

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
};

export type ResolvedKey = { provider: OnboardingProvider; apiKey: string };

type Profile = typeof userProfiles.$inferSelect | undefined;

export function parseAssistantRequest(raw: string): AssistantRequest | null {
  try {
    const result = AssistantRequest.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Première clé utilisable de l'utilisateur, dans l'ordre de ASSISTANT_PROVIDERS. */
export function pickUserKey(keys: { provider: string; apiKey: string }[]): ResolvedKey | null {
  for (const provider of ONBOARDING_PROVIDERS) {
    const found = keys.find((k) => k.provider === provider && k.apiKey);
    if (found) return { provider, apiKey: found.apiKey };
  }
  return null;
}

export function serverKey(env: NodeJS.ProcessEnv = process.env): ResolvedKey | null {
  const apiKey = env.AI_API_KEY?.trim();
  if (!apiKey) return null;
  const provider = (env.AI_PROVIDER?.trim() || "Google Gemini") as OnboardingProvider;
  return ONBOARDING_PROVIDERS.includes(provider) ? { provider, apiKey } : null;
}

export function buildSystemPrompt(profile: Profile, context: string): string {
  const lines = [
    "Tu es l'assistant IA de Sonavit, un outil de prospection commerciale B2B.",
    "Tu aides l'utilisateur à trouver et qualifier des prospects, écrire des emails et des séquences de relance, préparer ses appels et répondre aux objections.",
    "Réponds dans la langue de l'utilisateur (français par défaut), de façon concrète et concise. En français, tutoie-le.",
    "Quand tu écris un email, donne un objet puis le corps, prêt à copier, sans jargon marketing.",
    "N'invente pas de chiffres ni de faits sur une entreprise réelle : si tu ne sais pas, dis-le.",
    "",
    PROSPECTING_INSTRUCTIONS,
  ];
  if (profile) {
    const facts = [
      profile.role && `Son rôle : ${profile.role}.`,
      profile.sector && `Son secteur : ${profile.sector}.`,
      profile.icp && `Ses clients idéaux : ${profile.icp}.`,
      profile.valueProposition && `Ce qu'il vend : ${profile.valueProposition}.`,
      profile.tone && `Ton souhaité : ${profile.tone}.`,
      profile.objections && `Objections fréquentes : ${profile.objections}.`,
      profile.goal && `Objectif : ${profile.goal}.`,
    ].filter((fact): fact is string => typeof fact === "string" && fact.length > 0);
    if (facts.length) lines.push("", "Ce que tu sais de l'utilisateur :", ...facts);
  }
  if (context.trim()) lines.push("", `Page ouverte dans Sonavit : ${context.trim()}.`);
  return lines.join("\n");
}

/** Historique + message courant, au format attendu par les fournisseurs. */
export function buildMessages(req: AssistantRequest): ChatMessage[] {
  const history: ChatMessage[] = req.history
    .filter((m) => m.text.trim())
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
  // Le premier message doit venir de l'utilisateur.
  while (history[0]?.role === "assistant") history.shift();

  const { texts, attachments } = readFiles(req.files);
  const prompt = req.prompt.trim() || (req.files.length ? "Analyse les fichiers joints." : "");
  const parts = [prompt, ...texts];
  if (req.knowledgeContext.trim()) parts.push(`Contexte fourni :\n${req.knowledgeContext}`);
  const content = parts.filter(Boolean).join("\n\n");
  return [...history, { role: "user", content, attachments }];
}

/** Sépare les fichiers joints : texte à mettre dans le message, images et PDF à part. */
export function readFiles(files: AssistantRequest["files"]) {
  const texts: string[] = [];
  const attachments: Attachment[] = [];
  for (const file of files) {
    if (file.encoding !== "base64") {
      texts.push(`Fichier joint « ${file.name} » :\n${file.content}`);
      continue;
    }
    const mediaType = sniffMediaType(file.content);
    if (mediaType) attachments.push({ name: file.name, mediaType, data: file.content });
    else texts.push(`(Fichier joint « ${file.name} » : format non lu par l'assistant.)`);
  }
  return { texts, attachments };
}

// shortcut: Gemini lit les PDF par son API native seulement, pas par l'API compatible OpenAI.
const READS: Partial<Record<OnboardingProvider, ("image" | "pdf")[]>> = {
  Anthropic: ["image", "pdf"],
  OpenAI: ["image", "pdf"],
  "Google Gemini": ["image"],
  "Mistral AI": ["image"],
  Perplexity: ["image"],
};

export function canProviderRead(provider: OnboardingProvider, mediaType: MediaType): boolean {
  return !!READS[provider]?.includes(mediaType === "application/pdf" ? "pdf" : "image");
}

/** Texte du message, avec la mention des pièces que ce fournisseur ne lit pas. */
function splitAttachments(provider: OnboardingProvider, message: ChatMessage) {
  const all = message.attachments ?? [];
  const read = all.filter((a) => canProviderRead(provider, a.mediaType));
  const unread = all
    .filter((a) => !read.includes(a))
    .map((a) => `(Fichier joint « ${a.name} » : format non lu par ce modèle.)`);
  return { read, text: [message.content, ...unread].join("\n\n") };
}

function toAnthropicMessage(message: ChatMessage): Anthropic.Beta.BetaMessageParam {
  const { read, text } = splitAttachments("Anthropic", message);
  if (!read.length) return { role: message.role, content: text };
  return {
    role: message.role,
    content: [
      ...read.map(({ name, mediaType, data }): Anthropic.Beta.BetaContentBlockParam =>
        mediaType === "application/pdf"
          ? {
              type: "document",
              title: name,
              source: { type: "base64", media_type: mediaType, data },
            }
          : { type: "image", source: { type: "base64", media_type: mediaType, data } },
      ),
      { type: "text", text },
    ],
  };
}

function toModelMessage(provider: OnboardingProvider, message: ChatMessage): ModelMessage {
  const { read, text } = splitAttachments(provider, message);
  if (message.role === "assistant" || !read.length) return { role: message.role, content: text };
  return {
    role: "user",
    content: [
      { type: "text", text },
      ...read.map((a) => ({
        type: "file" as const,
        mediaType: a.mediaType,
        data: a.data,
        filename: a.name,
      })),
    ],
  };
}

export async function loadUserData(
  userId: string,
): Promise<{ key: ResolvedKey | null; keys: ResolvedKey[]; profile: Profile }> {
  return withUser(userId, async (tx) => {
    const rows = await tx
      .select({ provider: userApiKeys.provider, encryptedKey: userApiKeys.encryptedKey })
      .from(userApiKeys)
      .where(eq(userApiKeys.userId, userId));
    const keys = rows.flatMap((row) => {
      try {
        return [
          {
            provider: row.provider,
            apiKey: openSecret(row.encryptedKey, `${userId}:${row.provider}`),
          },
        ];
      } catch {
        return [];
      }
    });
    const [profile] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    const usable = ONBOARDING_PROVIDERS.flatMap(
      (provider) => pickUserKey(keys.filter((k) => k.provider === provider)) ?? [],
    );
    return { key: usable[0] ?? null, keys: usable, profile };
  });
}

async function* streamAnthropic(
  key: ResolvedKey,
  model: string,
  system: string,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  const client = new Anthropic({ apiKey: key.apiKey });
  const stream = client.beta.messages.stream(
    {
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system,
      messages: messages.map(toAnthropicMessage),
    },
    { signal },
  );
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      yield event.delta.text;
    }
  }
  const final = await stream.finalMessage();
  if (final.stop_reason === "refusal") {
    yield "\n\nJe ne peux pas répondre à cette demande.";
  }
}

async function* streamOpenAiCompatible(
  key: ResolvedKey,
  config: Extract<ProviderConfig, { kind: "openai-compatible" }>,
  system: string,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  const provider = createOpenAICompatible({
    name: key.provider.toLowerCase().replace(/\s+/g, "-"),
    baseURL: config.baseURL,
    apiKey: key.apiKey,
  });
  const result = streamText({
    model: provider(config.model),
    system,
    messages: messages.map((message) => toModelMessage(key.provider, message)),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    abortSignal: signal,
    onError: () => {},
  });
  // textStream avale les erreurs (clé refusée, modèle inconnu) : on lit le flux complet.
  for await (const part of result.fullStream) {
    if (part.type === "text-delta") yield part.text;
    else if (part.type === "error") throw part.error;
  }
}

export function streamReply(
  key: ResolvedKey,
  system: string,
  messages: ChatMessage[],
  signal: AbortSignal,
  model?: string,
): AsyncGenerator<string> {
  const base = ASSISTANT_PROVIDERS[key.provider];
  const config = model ? { ...base, model } : base;
  return config.kind === "anthropic"
    ? streamAnthropic(key, config.model, system, messages, signal)
    : streamOpenAiCompatible(key, config, system, messages, signal);
}

const BRAND_PROVIDERS: Record<string, OnboardingProvider> = {
  claude: "Anthropic",
  chatgpt: "OpenAI",
  gemini: "Google Gemini",
  mistral: "Mistral AI",
  groq: "Groq",
  deepseek: "DeepSeek",
  perplexity: "Perplexity",
};

/** Identifiant du menu des modèles → identifiant attendu par le fournisseur. */
export function apiModelId(brand: string, id: string): string {
  if (!/^[\w.-]+$/.test(id)) return "";
  if (brand === "claude") return `claude-${id.replace(/\./g, "-")}`;
  // Groq nomme ces modèles avec leur éditeur : openai/gpt-oss-120b.
  return brand === "groq" && id.startsWith("gpt-oss") ? `openai/${id}` : id;
}

/** Clé et modèle pour le choix du menu ; null : aucune clé nulle part. */
export function chooseModel(
  keys: ResolvedKey[],
  brand: string,
  id: string,
  env: NodeJS.ProcessEnv = process.env,
) {
  const wanted = BRAND_PROVIDERS[brand];
  const chosen = keys.find((k) => k.provider === wanted);
  const key = chosen ?? keys[0] ?? serverKey(env);
  if (!key) return null;
  const standard = ASSISTANT_PROVIDERS[key.provider].model;
  const picked = (chosen && apiModelId(brand, id)) || standard;
  return { key, picked, standard, missing: wanted && !chosen ? wanted : null };
}

export type ModelChoice = NonNullable<ReturnType<typeof chooseModel>>;

/** Le modèle choisi d'abord ; s'il échoue avant d'écrire, le modèle standard du fournisseur. */
export async function* replyDeltas(
  { key, picked, standard }: ModelChoice,
  system: string,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  let sent = false;
  try {
    for await (const delta of streamReply(key, system, messages, signal, picked)) {
      if (!delta) continue;
      sent = true;
      yield delta;
    }
    return;
  } catch (error) {
    if (sent || signal.aborted || picked === standard) throw error;
  }
  yield* streamReply(key, system, messages, signal, standard);
  yield `\n\n_${picked} indisponible avec votre clé : réponse avec ${standard}._`;
}

const encoder = new TextEncoder();
const sse = (payload: unknown) => encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);

function sseResponse(produce: (send: (payload: unknown) => void) => Promise<void>): Response {
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => controller.enqueue(sse(payload));
      try {
        await produce(send);
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

const json = (status: number, message: string, headers: Record<string, string> = {}) =>
  Response.json({ error: message }, { status, headers });

/** Message lisible pour une erreur du fournisseur (clé refusée, quota épuisé...). */
export function providerErrorMessage(provider: string, error: unknown): string {
  const status =
    (error as { status?: unknown; statusCode?: unknown } | null)?.status ??
    (error as { statusCode?: unknown } | null)?.statusCode;
  if (status === 401 || status === 403) {
    return `Ta clé ${provider} a été refusée. Vérifie-la dans Paramètres → Capacités → Clés API.`;
  }
  if (status === 402) {
    return `Ton compte ${provider} n'a pas d'offre active pour l'API. Active une offre (gratuite si le fournisseur en propose) dans sa console, puis réessaie.`;
  }
  if (status === 429) {
    return `Le quota de ta clé ${provider} est épuisé pour le moment. Réessaie dans quelques minutes.`;
  }
  return `${provider} ne répond pas pour le moment. Réessaie dans un instant.`;
}

export async function handleAssistantRequest(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) return json(403, "Origine de requête invalide.");
  const user = await getCurrentUser(request);
  if (!user) return json(401, "Authentification requise.");

  const raw = await readLimitedBody(request, MAX_BODY_BYTES);
  if (raw === null) return json(413, "Message trop long.");
  const input = parseAssistantRequest(raw);
  if (!input || (!input.prompt.trim() && !input.files.length))
    return json(400, "Message invalide.");

  let retryAfter: number | null;
  try {
    retryAfter = await consumeAiQuota(user.id);
  } catch (error) {
    if (error instanceof PaymentRequiredError) return json(402, error.message);
    throw error;
  }
  if (retryAfter !== null) {
    return json(429, "Trop de messages d'affilée. Réessaie dans un moment.", {
      "Retry-After": String(retryAfter),
    });
  }

  const { keys, profile } = await loadUserData(user.id);
  const choice = chooseModel(keys, input.brand, input.model);
  const system = buildSystemPrompt(profile, input.context);
  const messages = buildMessages(input);

  return sseResponse(async (send) => {
    if (!choice) {
      send({ delta: NO_KEY_MESSAGE });
      send({ done: true });
      return;
    }
    let sent = false;
    try {
      for await (const delta of replyDeltas(choice, system, messages, request.signal)) {
        if (!delta) continue;
        sent = true;
        send({ delta });
      }
      send({ done: true });
    } catch (error) {
      if (request.signal.aborted) return;
      const name = error instanceof Error ? error.name : typeof error;
      // Code HTTP + début du message du fournisseur : jamais la clé ni la conversation.
      const status = (error as { statusCode?: unknown } | null)?.statusCode ?? "?";
      const detail = error instanceof Error ? error.message.slice(0, 160) : "";
      console.error(
        `[assistant] échec ${choice.key.provider} (${choice.picked}) : ${name} ${status} ${detail}`,
      );
      const message = providerErrorMessage(choice.key.provider, error);
      if (sent) send({ error: message, retryable: false });
      else {
        send({ delta: message });
        send({ done: true });
      }
    }
  });
}
