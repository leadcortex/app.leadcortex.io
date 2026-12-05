// frontend/lib/ai/assistant-transport.ts

import { asksForCode } from "@/lib/ai/needs-reasoning";
import {
  generateReply,
  type AssistantAttachment,
  type AssistantFileContent,
  type AssistantMessage,
} from "@/components/ai-assistant/assistant-engine";

export type Usage = { tokensIn: number; tokensOut: number; cents: number };

export type StreamChunk =
  | { type: "reasoning-delta"; delta: string }
  | { type: "text-delta"; delta: string }
  | { type: "done"; usage?: Usage }
  | { type: "error"; message: string; retryable?: boolean };

export type SendRequest = {
  prompt: string;
  context: string;
  attachments: AssistantAttachment[];
  fileContents: AssistantFileContent[];
  knowledgeContext: string;
  history: AssistantMessage[];
  /** Mode raisonnement : le modèle réfléchit avant de répondre. */
  reasoning?: boolean;
  /** Choix du menu des modèles. */
  brand?: string;
  model?: string;
  signal: AbortSignal;
};

export interface AssistantTransport {
  send(req: SendRequest): AsyncIterable<StreamChunk>;
}

const MOCK_CHUNK_SIZE = 3;
const MOCK_TICK_MS = 18;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function mockReasoning(prompt: string, context: string, files: number) {
  const subject = prompt.replace(/\s+/g, " ").trim().slice(0, 60);
  return [
    `La demande porte sur « ${subject}${prompt.length > 60 ? "…" : ""} », depuis la page ${context}.`,
    files > 0
      ? `Je lis d'abord les ${files} fichier${files > 1 ? "s" : ""} joint${files > 1 ? "s" : ""} pour en tirer les éléments utiles.`
      : "Aucun fichier joint : je m'appuie sur les données de la page et l'historique.",
    "Je liste les options possibles, puis je garde celle qui répond le plus directement.",
    ...(asksForCode(prompt)
      ? [
          "",
          "Esquisse avant d'écrire la version finale :",
          "",
          "```typescript",
          "// Idée : partir des signaux récents, puis trier par score",
          "const chauds = leads",
          "  .filter((l) => l.signalAgeDays <= 7)",
          "  .sort((a, b) => b.score - a.score);",
          "```",
          "",
          "Le tri suffit ; inutile d'ajouter une pondération à ce stade.",
        ]
      : []),
    "Je vérifie que la réponse reste courte et donne une action concrète.",
  ].join("\n");
}

export class MockTransport implements AssistantTransport {
  async *send(req: SendRequest): AsyncIterable<StreamChunk> {
    await sleep(420, req.signal);

    if (req.reasoning) {
      // Simulation : des étapes de réflexion arrivent mot à mot avant la réponse.
      const thoughts = mockReasoning(req.prompt, req.context, req.attachments.length);
      for (const word of thoughts.split(/(?<= )/)) {
        if (req.signal.aborted) return;
        yield { type: "reasoning-delta", delta: word };
        await sleep(28, req.signal);
      }
      await sleep(250, req.signal);
    }

    const fullText = generateReply(
      req.prompt,
      req.context,
      req.attachments,
      req.fileContents,
      req.knowledgeContext,
    );
    let i = 0;
    while (i < fullText.length) {
      if (req.signal.aborted) return;
      const delta = fullText.slice(i, i + MOCK_CHUNK_SIZE);
      i += MOCK_CHUNK_SIZE;
      yield { type: "text-delta", delta };
      await sleep(MOCK_TICK_MS, req.signal);
    }

    const approxTokensOut = Math.max(1, Math.round(fullText.length / 4));
    const approxTokensIn = Math.max(
      1,
      Math.round(
        (req.prompt.length +
          req.knowledgeContext.length +
          req.fileContents.reduce((total, file) => total + file.content.length, 0)) /
          4,
      ),
    );
    yield {
      type: "done",
      usage: {
        tokensIn: approxTokensIn,
        tokensOut: approxTokensOut,
        cents: Math.round(((approxTokensIn + approxTokensOut) / 1000) * 0.3 * 100) / 100,
      },
    };
  }
}

export type HttpSSEOptions = {
  endpoint: string;
  headers?: Record<string, string>;
  connectTimeoutMs?: number;
};

export class HttpSSETransport implements AssistantTransport {
  constructor(private options: HttpSSEOptions) {}

  async *send(req: SendRequest): AsyncIterable<StreamChunk> {
    const { endpoint, headers = {}, connectTimeoutMs = 30_000 } = this.options;
    const controller = new AbortController();
    const onOuterAbort = () => controller.abort();
    req.signal.addEventListener("abort", onOuterAbort, { once: true });
    const connectTimer = window.setTimeout(() => controller.abort(), connectTimeoutMs);

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...headers },
        body: JSON.stringify({
          prompt: req.prompt,
          context: req.context,
          attachments: req.attachments.map((a) => ({ id: a.id, name: a.name, kind: a.kind })),
          files: req.fileContents,
          knowledgeContext: req.knowledgeContext,
          history: req.history.slice(-6),
          brand: req.brand,
          model: req.model,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      window.clearTimeout(connectTimer);
      const message = err instanceof Error ? err.message : String(err);
      yield { type: "error", message, retryable: true };
      return;
    }
    window.clearTimeout(connectTimer);

    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: unknown };
        if (typeof body.error === "string" && body.error) message = body.error;
      } catch {
        // Corps non JSON : on garde le code HTTP.
      }
      yield { type: "error", message, retryable: response.status >= 500 };
      return;
    }
    if (!response.body) {
      yield { type: "error", message: "Flux vide", retryable: false };
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const evt of events) {
          const chunk = parseSSEEvent(evt);
          if (chunk) yield chunk;
        }
      }
      if (buffer.trim()) {
        const chunk = parseSSEEvent(buffer);
        if (chunk) yield chunk;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      yield { type: "error", message, retryable: true };
    } finally {
      req.signal.removeEventListener("abort", onOuterAbort);
      try {
        reader.releaseLock();
      } catch {}
    }
  }
}

function parseSSEEvent(raw: string): StreamChunk | null {
  let data = "";
  for (const line of raw.split("\n")) {
    if (line.startsWith("data:")) data += line.slice(5).trimStart();
  }
  if (!data || data === "[DONE]") return data === "[DONE]" ? { type: "done" } : null;
  try {
    const obj = JSON.parse(data);
    if (typeof obj.delta === "string") return { type: "text-delta", delta: obj.delta };
    if (obj.done) return { type: "done", usage: obj.usage };
    if (obj.error) return { type: "error", message: String(obj.error), retryable: !!obj.retryable };
  } catch {}
  return null;
}

export type RetryOptions = {
  maxAttempts?: number;
  baseDelayMs?: number;
  factor?: number;
  jitterMs?: number;
  onRetry?: (attempt: number, delayMs: number, lastError: string) => void;
};

const DEFAULT_RETRY: Required<Omit<RetryOptions, "onRetry">> = {
  maxAttempts: 3,
  baseDelayMs: 400,
  factor: 2,
  jitterMs: 200,
};

export async function withRetry(
  fn: (attempt: number) => Promise<boolean>,
  options: RetryOptions = {},
): Promise<boolean> {
  const cfg = { ...DEFAULT_RETRY, ...options };
  let lastError = "";
  for (let attempt = 1; attempt <= cfg.maxAttempts; attempt++) {
    const ok = await fn(attempt);
    if (ok) return true;
    lastError = `Tentative ${attempt} échouée`;
    if (attempt < cfg.maxAttempts) {
      const delay =
        cfg.baseDelayMs * Math.pow(cfg.factor, attempt - 1) + Math.random() * cfg.jitterMs;
      options.onRetry?.(attempt, Math.round(delay), lastError);
      await new Promise((r) => window.setTimeout(r, delay));
    }
  }
  return false;
}
