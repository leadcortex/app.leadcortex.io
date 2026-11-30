// frontend/components/ai-assistant/assistant-bus.ts

import { toast } from "sonner";
import { FEATURES } from "@/lib/core/feature-flags";
import type { AssistantAttachment } from "./assistant-engine";

export const ASSISTANT_OPEN_EVENT = "lc:assistant-open";

export type AssistantOpenDetail = {
  prompt?: string;

  attachments?: AssistantAttachment[];
};

export function openAssistant(detail: AssistantOpenDetail = {}): void {
  if (typeof window === "undefined") return;
  // Assistant en pause pour le MVP (réponses encore simulées) : on prévient au lieu d'ouvrir.
  if (!FEATURES.assistant) {
    toast("L'assistant IA arrive bientôt.");
    return;
  }
  window.dispatchEvent(new CustomEvent<AssistantOpenDetail>(ASSISTANT_OPEN_EVENT, { detail }));
}
