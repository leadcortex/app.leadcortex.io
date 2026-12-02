// frontend/components/file-viewer/viewer-ui.tsx
// Petits éléments communs aux éditeurs de la visionneuse : info-bulle, bouton d'outil,
// séparateur, nuancier.

"use client";

import { forwardRef } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/core/utils";

export function Tip({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top" className="z-[260]">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export const ToolButton = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    active?: boolean;
    label: string;
    size?: "sm" | "md";
  }
>(function ToolButton({ active, label, size = "md", className, children, ...rest }, ref) {
  return (
    <Tip label={label}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={cn(
          "grid shrink-0 place-items-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-35",
          size === "sm" ? "size-8" : "size-9 sm:size-10",
          active
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  );
});

export function Divider({ vertical }: { vertical?: boolean }) {
  return vertical ? (
    <span className="my-1 h-px w-6 shrink-0 bg-border" />
  ) : (
    <span className="mx-1 h-6 w-px shrink-0 bg-border" />
  );
}

export const SWATCHES = [
  "#111827",
  "#6b7280",
  "#ffffff",
  "#ef4444",
  "#f97316",
  "#facc15",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
  "#ec4899",
];

export const HIGHLIGHTS = ["#fef08a", "#bbf7d0", "#bfdbfe", "#fbcfe8", "#fed7aa", "#e9d5ff"];

/** Nuancier : pastilles + couleur libre (+ « aucune » si autorisé). */
export function ColorGrid({
  value,
  onPick,
  colors = SWATCHES,
  allowNone,
}: {
  value: string | null;
  onPick: (color: string | null) => void;
  colors?: string[];
  allowNone?: boolean;
}) {
  return (
    <div className="grid grid-cols-6 gap-1.5">
      {allowNone && (
        <button
          type="button"
          onClick={() => onPick(null)}
          aria-label="Aucune"
          aria-pressed={value === null}
          className={cn(
            "relative size-7 overflow-hidden rounded-full border border-border bg-background",
            value === null && "ring-2 ring-primary ring-offset-2 ring-offset-background",
          )}
        >
          <span className="absolute left-1/2 top-1/2 h-px w-9 -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-red-500" />
        </button>
      )}
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onPick(c)}
          aria-label={c}
          aria-pressed={value?.toLowerCase() === c}
          className={cn(
            "size-7 rounded-full border border-black/15 transition-transform hover:scale-110",
            value?.toLowerCase() === c &&
              "ring-2 ring-primary ring-offset-2 ring-offset-background",
          )}
          style={{ background: c }}
        />
      ))}
      <label
        className="relative grid size-7 cursor-pointer place-items-center overflow-hidden rounded-full border border-border bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]"
        title=""
      >
        <span className="sr-only">Couleur personnalisée</span>
        <input
          type="color"
          value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
          onChange={(e) => onPick(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}

/** Panneau flottant au-dessus d'une barre d'outils. */
export function Popover({
  open,
  children,
  className,
}: {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  if (!open) return null;
  return (
    <div
      className={cn(
        "absolute z-20 w-max max-w-[calc(100vw-1rem)] rounded-2xl border border-border bg-background p-3 shadow-2xl",
        className,
      )}
    >
      {children}
    </div>
  );
}
