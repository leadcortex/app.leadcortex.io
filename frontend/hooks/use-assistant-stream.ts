// frontend/hooks/use-assistant-stream.ts

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  HttpSSETransport,
  withRetry,
  type AssistantTransport,
  type SendRequest,
  type StreamChunk,
  type Usage,
} from "@/lib/ai/assistant-transport";
import type {
  AssistantAttachment,
  AssistantFileContent,
  AssistantMessage,
  AssistantReasoning,
} from "@/components/ai-assistant/assistant-engine";

export type StreamPhase = "idle" | "thinking" | "streaming" | "done" | "error";

export type AssistantStreamState = {
  phase: StreamPhase;
  text: string;
  /** Réflexion reçue jusqu'ici (mode raisonnement). */
  reasoning: string;
  usage: Usage | null;
  error: string | null;
};

export type StartOptions = {
  prompt: string;
  context: string;
  attachments?: AssistantAttachment[];
  fileContents?: AssistantFileContent[];
  knowledgeContext?: string;
  history?: AssistantMessage[];
  reasoning?: boolean;
  brand?: string;
  model?: string;
  onDone?: (fullText: string, usage: Usage | null, reasoning?: AssistantReasoning) => void;
  onError?: (message: string) => void;
};

const initialState: AssistantStreamState = {
  phase: "idle",
  text: "",
  reasoning: "",
  usage: null,
  error: null,
};

// Vraie IA : le serveur choisit la clé de l'utilisateur (voir src/server/assistant).
const defaultTransport: AssistantTransport = new HttpSSETransport({
  endpoint: "/api/assistant",
  connectTimeoutMs: 60_000,
});

export function useAssistantStream(transport: AssistantTransport = defaultTransport) {
  const [state, setState] = useState<AssistantStreamState>(initialState);
  const abortRef = useRef<AbortController | null>(null);
  const bufferRef = useRef<string>("");
  const reasoningRef = useRef<string>("");
  const reasoningStart = useRef<number>(0);
  const reasoningEnd = useRef<number>(0);

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const reset = useCallback(() => {
    abort();
    bufferRef.current = "";
    setState(initialState);
  }, [abort]);

  useEffect(() => () => abort(), [abort]);

  const start = useCallback(
    async (options: StartOptions) => {
      abort();
      const controller = new AbortController();
      abortRef.current = controller;
      bufferRef.current = "";
      reasoningRef.current = "";
      reasoningStart.current = Date.now();
      reasoningEnd.current = 0;
      setState({ phase: "thinking", text: "", reasoning: "", usage: null, error: null });

      const request: SendRequest = {
        prompt: options.prompt,
        context: options.context,
        attachments: options.attachments ?? [],
        fileContents: options.fileContents ?? [],
        knowledgeContext: options.knowledgeContext ?? "",
        history: options.history ?? [],
        reasoning: options.reasoning,
        brand: options.brand,
        model: options.model,
        signal: controller.signal,
      };

      const runOnce = async (): Promise<boolean> => {
        try {
          let sawDelta = false;
          for await (const chunk of transport.send(request)) {
            if (controller.signal.aborted) return false;
            handleChunk(chunk, sawDelta);
            if (chunk.type === "text-delta") sawDelta = true;
            if (chunk.type === "done") return true;
            if (chunk.type === "error") {
              if (!chunk.retryable) {
                finish("error", chunk.message);
                return true;
              }
              return false;
            }
          }
          return true;
        } catch (err) {
          if ((err as Error).name === "AbortError") return true;
          return false;
        }
      };

      const handleChunk = (chunk: StreamChunk, alreadyStreaming: boolean) => {
        if (chunk.type === "reasoning-delta") {
          reasoningRef.current += chunk.delta;
          setState((s) => ({ ...s, phase: "thinking", reasoning: reasoningRef.current }));
        } else if (chunk.type === "text-delta") {
          if (!reasoningEnd.current) reasoningEnd.current = Date.now();
          bufferRef.current += chunk.delta;
          setState((s) => ({
            phase: alreadyStreaming ? "streaming" : "streaming",
            text: bufferRef.current,
            reasoning: s.reasoning,
            usage: s.usage,
            error: null,
          }));
        } else if (chunk.type === "done") {
          setState((s) => ({
            phase: "done",
            text: bufferRef.current,
            reasoning: s.reasoning,
            usage: chunk.usage ?? s.usage,
            error: null,
          }));
        } else if (chunk.type === "error") {
          setState((s) => ({ ...s, phase: "error", error: chunk.message }));
        }
      };

      const finish = (phase: StreamPhase, error: string | null) => {
        setState({
          phase,
          text: bufferRef.current,
          reasoning: reasoningRef.current,
          usage: null,
          error,
        });
        if (error) options.onError?.(error);
      };

      const success = await withRetry(runOnce, {
        maxAttempts: 3,
        onRetry: (_attempt, delayMs) => {
          setState((s) => ({
            ...s,
            phase: "thinking",
            error: `Nouvelle tentative dans ${Math.round(delayMs / 100) / 10} s…`,
          }));
        },
      });

      if (!success) {
        finish("error", "Impossible d'obtenir une réponse après plusieurs tentatives.");
        return;
      }

      if (!controller.signal.aborted) {
        const thought = reasoningRef.current.trim();
        options.onDone?.(
          bufferRef.current,
          null,
          thought
            ? {
                text: thought,
                durationMs: (reasoningEnd.current || Date.now()) - reasoningStart.current,
              }
            : undefined,
        );
      }
    },
    [transport, abort],
  );

  return { ...state, start, abort, reset };
}
