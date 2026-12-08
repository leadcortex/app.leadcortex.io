// frontend/components/agent/agent-terminal.tsx
// Terminal de l'agent : fermé par défaut, on le tire depuis le bas de la page (ou
// clic, Entrée, flèches). Il montre les commandes tapées et leur sortie brute.

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/core/utils";
import type { Line } from "./use-agent";

const OPEN_HEIGHT = 240;
const MIN_HEIGHT = 120;
const maxHeight = () => Math.round(window.innerHeight * 0.6);
const clamp = (h: number) =>
  h < MIN_HEIGHT / 2 ? 0 : Math.min(maxHeight(), Math.max(MIN_HEIGHT, h));

const time = (at: number) =>
  new Date(at).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

export function AgentTerminal({ lines }: { lines: Line[] }) {
  const [height, setHeight] = useState(0);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const steps = lines.filter((l) => l.from === "step");
  const running = steps.some((s) => s.state === "running");

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [lines, height]);

  return (
    <div className="shrink-0 border-t border-border bg-background">
      <button
        type="button"
        aria-expanded={height > 0}
        aria-controls="agent-terminal"
        aria-label={height > 0 ? "Fermer le terminal de l'agent" : "Ouvrir le terminal de l'agent"}
        className="flex h-6 w-full cursor-row-resize touch-none items-center justify-center gap-2 text-xs text-muted-foreground hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag.current = { y: e.clientY, h: height, moved: false };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const delta = drag.current.y - e.clientY;
          if (Math.abs(delta) > 4) drag.current.moved = true;
          if (drag.current.moved)
            setHeight(Math.max(0, Math.min(maxHeight(), drag.current.h + delta)));
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          setHeight((h) => (d.moved ? clamp(h) : d.h > 0 ? 0 : OPEN_HEIGHT));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") setHeight((h) => clamp((h || MIN_HEIGHT) + 40));
          else if (e.key === "ArrowDown") setHeight((h) => clamp(h - 40));
          else return;
          e.preventDefault();
        }}
        onClick={(e) => {
          // Clavier (Entrée, Espace) : le pointeur gère déjà le clic souris.
          if (e.detail === 0) setHeight((h) => (h > 0 ? 0 : OPEN_HEIGHT));
        }}
      >
        <span aria-hidden className="h-1 w-8 rounded-full bg-border" />
        <span>Terminal</span>
        {running && <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-primary" />}
      </button>
      <div
        id="agent-terminal"
        ref={body}
        hidden={height === 0}
        style={{ height }}
        className="overflow-y-auto bg-secondary/40 px-4 py-2 font-mono text-xs leading-relaxed"
        aria-live="polite"
      >
        {height === 0 ? null : steps.length === 0 ? (
          <p className="text-muted-foreground">Aucune commande pour l'instant.</p>
        ) : (
          steps.map((s) => (
            <div key={s.id} className="py-1">
              <p>
                <span className="text-muted-foreground">{time(s.startedAt ?? 0)} </span>${" "}
                {commandText(s)}
              </p>
              {s.state === "running" ? (
                <p className="text-muted-foreground">en cours…</p>
              ) : (
                <p
                  className={cn(
                    "whitespace-pre-wrap break-words",
                    s.state === "failed" && "text-destructive",
                  )}
                >
                  {s.state === "failed" ? "erreur : " : ""}
                  {s.output}
                  {s.ms !== undefined && (
                    <span className="text-muted-foreground"> ({s.ms} ms)</span>
                  )}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** La commande telle que l'agent l'a tapée : `to_list {"name":"Lyon"}`. */
export function commandText(line: Line): string {
  if (!line.command) return line.text;
  const { type, ...args } = line.command;
  return Object.keys(args).length ? `${type} ${JSON.stringify(args)}` : type;
}
