// frontend/components/map/map-controls.tsx
// Boutons posés sur la carte : filtres par type de point et navigation.

import type { ReactNode } from "react";
import { ArrowUp, Globe, Loader2, Minus, Plus, Target, Users } from "@/components/icons";
import { KIND_COLORS, KIND_LABELS, type PointKind } from "@/lib/map/map-points";
import { cn } from "@/lib/core/utils";

const KINDS: PointKind[] = ["prospect", "company", "suggestion", "ai"];

const SURFACE = "border border-border/70 bg-background/95 shadow-md backdrop-blur";

export function MapFilters({
  counts,
  visible,
  onToggle,
  className,
}: {
  counts: Record<PointKind, number>;
  visible: Record<PointKind, boolean>;
  onToggle: (kind: PointKind) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Points affichés"
      className={cn(
        "pointer-events-none flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] md:flex-wrap",
        className,
      )}
    >
      {KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          onClick={() => onToggle(kind)}
          aria-pressed={visible[kind]}
          title={`${visible[kind] ? "Masquer" : "Afficher"} : ${KIND_LABELS[kind]}`}
          className={cn(
            "pointer-events-auto inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3 text-[13px] font-medium transition-colors md:h-9",
            SURFACE,
            visible[kind]
              ? "text-foreground hover:bg-surface"
              : "text-muted-foreground opacity-80 hover:bg-surface hover:opacity-100",
          )}
        >
          <span
            aria-hidden
            className="size-3 shrink-0 rounded-full border-2"
            style={{
              borderColor: KIND_COLORS[kind],
              backgroundColor: visible[kind] ? KIND_COLORS[kind] : "transparent",
            }}
          />
          {KIND_LABELS[kind]}
          <span className="tabular-nums text-muted-foreground">{counts[kind]}</span>
        </button>
      ))}
    </div>
  );
}

function Tool({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid size-11 shrink-0 place-items-center text-foreground transition-colors hover:bg-surface disabled:text-muted-foreground/50 disabled:hover:bg-transparent md:size-10 [&_svg]:size-5"
    >
      {children}
    </button>
  );
}

export function MapTools({
  onZoom,
  onFitOwn,
  canFitOwn,
  onWorld,
  onLocate,
  locating,
  tilted,
  onResetNorth,
  className,
}: {
  onZoom: (delta: number) => void;
  onFitOwn: () => void;
  canFitOwn: boolean;
  onWorld: () => void;
  onLocate: () => void;
  locating: boolean;
  /** La carte est tournée ou inclinée : on propose de la remettre droite. */
  tilted: boolean;
  onResetNorth: () => void;
  className?: string;
}) {
  const group = cn("pointer-events-auto flex overflow-hidden rounded-xl md:flex-col", SURFACE);
  return (
    <div className={cn("flex justify-end gap-2 md:flex-col md:items-end", className)}>
      {tilted && (
        <div className={group}>
          <Tool label="Remettre le nord en haut" onClick={onResetNorth}>
            <ArrowUp />
          </Tool>
        </div>
      )}
      <div className={group}>
        <Tool label="Voir mes prospects et entreprises" onClick={onFitOwn} disabled={!canFitOwn}>
          <Users />
        </Tool>
        <Tool label="Vue monde" onClick={onWorld}>
          <Globe />
        </Tool>
        <Tool label="Ma position" onClick={onLocate} disabled={locating}>
          {locating ? <Loader2 className="animate-spin" /> : <Target />}
        </Tool>
      </div>
      <div className={group}>
        <Tool label="Zoom arrière" onClick={() => onZoom(-1)}>
          <Minus />
        </Tool>
        {/* Sur ordinateur, le + passe au-dessus du −. */}
        <div className="md:-order-1">
          <Tool label="Zoom avant" onClick={() => onZoom(1)}>
            <Plus />
          </Tool>
        </div>
      </div>
    </div>
  );
}
