// frontend/components/dashboard/sections-customizer.tsx

import type { ReactNode } from "react";
import { ChevronDown, ChevronUp, Eye, EyeOff, RotateCcw } from "@/components/icons";
import { DASH_SECTIONS, useSectionsPrefs, type DashSectionId } from "@/lib/dashboard/sections";
import { cn } from "@/lib/core/utils";

const DRAWINGS: Record<DashSectionId, ReactNode> = {
  prospects: (
    <>
      {[4, 16, 28].map((y) => (
        <g key={y}>
          <circle cx="8" cy={y + 4} r="4" />
          <rect x="18" y={y + 2} width="76" height="4" rx="2" />
        </g>
      ))}
      <path d="M120 4h112l-16 11h-80zM140 19h72l-12 10h-48zM156 33h40v3h-40z" />
    </>
  ),
  companies: (
    <>
      <path d="M4 40V8h28v32zM38 40V18h22v22zM66 40V26h18v14z" />
      {[6, 18, 30].map((y) => (
        <g key={y}>
          <rect x="112" y={y} width="8" height="8" rx="2" />
          <rect x="128" y={y + 2} width="104" height="4" rx="2" />
        </g>
      ))}
    </>
  ),
  engagement: (
    <>
      <path
        d="M4 32l24-10 24 4 24-16 24 8 24-12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      {[150, 168, 186, 204, 222].map((x, i) => (
        <rect key={x} x={x} y={28 - i * 5} width="10" height={8 + i * 5} rx="2" />
      ))}
    </>
  ),
  deals: (
    <>
      <circle
        cx="24"
        cy="20"
        r="13"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeDasharray="52 6 18 6"
      />
      {[6, 18, 30].map((y) => (
        <g key={y}>
          <rect x="56" y={y} width="120" height="4" rx="2" />
          <rect x="200" y={y} width="32" height="4" rx="2" />
        </g>
      ))}
    </>
  ),
  workflows: (
    <>
      <path
        d="M44 20h40M124 20h20V8h20M144 20v12h20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <rect x="4" y="12" width="40" height="16" rx="4" />
      <rect x="84" y="12" width="40" height="16" rx="4" />
      <rect x="164" y="1" width="40" height="14" rx="4" />
      <rect x="164" y="25" width="40" height="14" rx="4" />
    </>
  ),
  agenda: (
    <>
      {[4, 16, 28].map((y) => (
        <g key={y}>
          <rect x="4" y={y} width="8" height="8" rx="2" />
          <rect x="18" y={y + 2} width="84" height="4" rx="2" />
        </g>
      ))}
      <rect x="128" y="4" width="104" height="32" rx="4" fillOpacity="0.5" />
      {[136, 160, 184, 208].map((x) => (
        <rect key={x} x={x} y="20" width="16" height="8" rx="2" />
      ))}
    </>
  ),
};

function TileButton({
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
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}

export function SectionsCustomizer() {
  const { prefs, toggle, move, reset } = useSectionsPrefs();

  return (
    <div className="mx-auto w-full min-w-0 max-w-sm space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Sections de la page</p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
        >
          <RotateCcw className="size-3" /> Réinitialiser
        </button>
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-surface/40 p-2">
        <div aria-hidden className="grid grid-cols-5 gap-2 text-foreground/10">
          <span className="col-span-2 h-2 rounded bg-current" />
          <span className="col-start-5 h-2 w-2 justify-self-end rounded-full bg-current" />
          <span className="col-span-2 h-12 rounded-lg bg-current" />
          <span className="col-span-3 h-12 rounded-lg bg-current" />
        </div>

        <ul className="space-y-2">
          {prefs.order.map((id, index) => {
            const label = DASH_SECTIONS.find((s) => s.id === id)!.label;
            const hidden = prefs.hidden.includes(id);
            return (
              <li
                key={id}
                data-section={id}
                className={cn(
                  "rounded-lg border bg-background p-2",
                  hidden ? "border-dashed border-border" : "border-border",
                )}
              >
                <div className="flex items-center gap-1">
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-xs font-medium",
                      hidden && "text-muted-foreground",
                    )}
                  >
                    {label}
                  </span>
                  <TileButton
                    label={hidden ? `Afficher ${label}` : `Masquer ${label}`}
                    onClick={() => toggle(id)}
                  >
                    {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </TileButton>
                  <TileButton
                    label={`Monter ${label}`}
                    onClick={() => move(id, -1)}
                    disabled={index === 0}
                  >
                    <ChevronUp className="size-4" />
                  </TileButton>
                  <TileButton
                    label={`Descendre ${label}`}
                    onClick={() => move(id, 1)}
                    disabled={index === prefs.order.length - 1}
                  >
                    <ChevronDown className="size-4" />
                  </TileButton>
                </div>
                <svg
                  aria-hidden
                  viewBox="0 0 236 40"
                  fill="currentColor"
                  className={cn("mt-1 h-auto w-full text-foreground/25", hidden && "opacity-30")}
                >
                  {DRAWINGS[id]}
                </svg>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
