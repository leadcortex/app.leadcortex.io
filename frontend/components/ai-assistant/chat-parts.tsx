// frontend/components/ai-assistant/chat-parts.tsx
// Éléments de message du chat : réflexion, versions d'un prompt, actions, sources, relances.

"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ExternalLink, Globe, Search } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import type { AssistantSource, AssistantStep } from "./assistant-engine";
import { MessageContent } from "./message-content";

/** Chaque ligne de réflexion reste un paragraphe ; les blocs de code sont laissés intacts. */
function spaced(text: string) {
  let inCode = false;
  return text
    .split("\n")
    .map((line) => {
      if (line.trim().startsWith("```")) inCode = !inCode;
      return inCode || line.trim().startsWith("```") ? line : `${line}\n`;
    })
    .join("\n");
}

function seconds(ms: number) {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/**
 * Réflexion du modèle. Pendant la réflexion, les dernières lignes défilent en traînée
 * estompée ; ensuite le bloc se replie derrière « Réflexion · 4 s › ».
 */
export function ReasoningBlock({
  text,
  durationMs,
  live = false,
}: {
  text: string;
  durationMs?: number;
  live?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = trailRef.current;
    if (live && el) el.scrollTop = el.scrollHeight;
  }, [text, live]);

  const label = live
    ? "Réflexion en cours"
    : durationMs
      ? `Réflexion · ${seconds(durationMs)}`
      : "Réflexion";

  return (
    <div className="text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="group inline-flex items-center gap-1.5 rounded-md py-0.5 pr-1.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronRight
          className={cn("size-3.5 transition-transform duration-200", open && "rotate-90")}
          strokeWidth={2}
        />
        <span className={cn("font-medium", live && "chat-shimmer")}>{label}</span>
      </button>

      {open ? (
        <div className="ml-[7px] mt-1 border-l-2 border-border pl-3 leading-relaxed text-muted-foreground">
          <MessageContent text={spaced(text)} className="text-xs" />
        </div>
      ) : (
        live &&
        text && (
          <div
            ref={trailRef}
            aria-hidden
            className="ml-[7px] mt-1 max-h-24 overflow-hidden border-l-2 border-border pl-3 leading-relaxed text-muted-foreground [mask-image:linear-gradient(to_bottom,transparent,black_55%)]"
          >
            <MessageContent text={spaced(text)} className="text-xs" />
          </div>
        )
      )}
    </div>
  );
}

/** Navigation entre les versions d'un prompt réécrit : ‹ 2/2 ›. */
export function VersionSwitcher({
  index,
  count,
  onChange,
  disabled,
}: {
  index: number;
  count: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  if (count < 2) return null;
  return (
    <div className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-muted-foreground">
      <button
        type="button"
        onClick={() => onChange(index - 1)}
        disabled={disabled || index === 0}
        aria-label="Version précédente"
        className="grid size-6 place-items-center rounded-md transition-colors hover:bg-secondary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
      >
        <ChevronLeft className="size-3.5" strokeWidth={2} />
      </button>
      <span aria-live="polite">
        {index + 1}/{count}
      </span>
      <button
        type="button"
        onClick={() => onChange(index + 1)}
        disabled={disabled || index === count - 1}
        aria-label="Version suivante"
        className="grid size-6 place-items-center rounded-md transition-colors hover:bg-secondary/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
      >
        <ChevronRight className="size-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}

/** Ce que l'assistant a fait pour répondre (recherche, lecture de fichiers…), repliable. */
export function StepsList({ steps }: { steps: AssistantStep[] }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  return (
    <div className="text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-md py-0.5 pr-1.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronRight
          className={cn("size-3.5 transition-transform duration-200", open && "rotate-90")}
          strokeWidth={2}
        />
        <span className="font-medium">
          {steps.length} action{steps.length > 1 ? "s" : ""} effectuée{steps.length > 1 ? "s" : ""}
        </span>
      </button>
      {open && (
        <ol className="ml-[7px] mt-1 space-y-1.5 border-l-2 border-border pl-3">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-2 text-muted-foreground">
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-600">
                <Check className="size-2.5" strokeWidth={3} />
              </span>
              <span className="min-w-0">
                <span className="text-foreground">{s.label}</span>
                {s.detail && <span className="block truncate">{s.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Sources citées dans la réponse. */
export function SourcesList({ sources }: { sources: AssistantSource[] }) {
  if (!sources.length) return null;
  const host = (url: string) => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  };
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Search className="size-3.5" /> Sources
      </p>
      <ol className="flex flex-wrap gap-1.5">
        {sources.map((s, i) => (
          <li key={s.url}>
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              title={s.title}
              className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-border bg-background py-1 pl-1 pr-2.5 text-xs transition-colors hover:border-primary/40"
            >
              <span className="grid size-4 shrink-0 place-items-center rounded-full bg-surface text-[10px] tabular-nums text-muted-foreground">
                {i + 1}
              </span>
              <Globe className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{host(s.url)}</span>
              <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Questions de relance proposées sous la dernière réponse. */
export function SuggestionChips({
  suggestions,
  onPick,
  disabled,
}: {
  suggestions: string[];
  onPick: (text: string) => void;
  disabled?: boolean;
}) {
  if (!suggestions.length) return null;
  return (
    <div className="flex flex-col items-start gap-1.5">
      {suggestions.map((s) => (
        <button
          key={s}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s)}
          className="max-w-full rounded-xl border border-border bg-background px-3 py-1.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-surface disabled:opacity-50"
        >
          {s}
        </button>
      ))}
    </div>
  );
}
