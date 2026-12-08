// frontend/components/common/collapsible-rule.tsx
// Titre de section repliable, comme un dossier dans VS Code :
//   ──────── Tous les prospects › ────────
// Un clic sur le nom (ou la flèche) masque ou affiche le contenu. L'état est gardé
// dans le navigateur quand `storageKey` est fourni.

import { useCallback, useState, type ReactNode } from "react";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/core/utils";

const PREFIX = "sonavit:replie:";

function readOpen(key: string | undefined, fallback: boolean): boolean {
  if (!key || typeof window === "undefined") return fallback;
  const v = window.localStorage.getItem(PREFIX + key);
  return v === null ? fallback : v === "1";
}

/** État ouvert/fermé, gardé dans le navigateur quand une clé est donnée. */
export function useCollapsed(key: string | undefined, defaultOpen = true) {
  const [open, setOpenState] = useState(() => readOpen(key, defaultOpen));
  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      if (key) window.localStorage.setItem(PREFIX + key, next ? "1" : "0");
    },
    [key],
  );
  return [open, setOpen] as const;
}

type RuleProps = {
  title: ReactNode;
  open: boolean;
  onToggle: () => void;
  /** Petit texte après le titre (nombre de prospects…). */
  meta?: ReactNode;
  /** Boutons à droite, hors de la zone cliquable. */
  actions?: ReactNode;
  size?: "md" | "sm";
  className?: string;
};

/** La ligne seule : utile dans un tableau (séparateur de page). */
export function CollapsibleRuleHeader({
  title,
  open,
  onToggle,
  meta,
  actions,
  size = "md",
  className,
}: RuleProps) {
  return (
    <div className={cn("flex items-center gap-2 md:gap-3", className)}>
      <span aria-hidden className="h-px w-10 shrink-0 bg-foreground/20 max-md:hidden" />
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          "group inline-flex min-w-0 items-center gap-1 rounded-md max-md:max-w-[50vw] max-md:shrink-0 px-1 text-left transition-colors hover:text-foreground",
          size === "md" ? "text-sm font-semibold" : "text-xs font-medium text-muted-foreground",
        )}
      >
        <span className="truncate">{title}</span>
        {meta !== undefined && (
          <span className="ml-1 min-w-0 truncate text-xs font-normal tabular-nums text-muted-foreground">
            {meta}
          </span>
        )}
        <ChevronRight
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out group-hover:text-foreground",
            open && "rotate-90",
          )}
        />
      </button>
      <span aria-hidden className="h-px min-w-4 flex-1 bg-foreground/20" />
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

export function CollapsibleSection({
  title,
  meta,
  actions,
  storageKey,
  defaultOpen = true,
  size,
  className,
  children,
}: Omit<RuleProps, "open" | "onToggle"> & {
  storageKey?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useCollapsed(storageKey, defaultOpen);
  return (
    <section className={className}>
      <CollapsibleRuleHeader
        title={title}
        meta={meta}
        actions={actions}
        size={size}
        open={open}
        onToggle={() => setOpen(!open)}
      />
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}

/**
 * Rail des pages : un trait vertical et un rond numéroté par page.
 *   │
 *   1
 *   │
 *   2
 * Un clic sur un rond va à la page ; la page affichée est pleine.
 */
export function PageRail({
  count,
  current,
  onSelect,
  className,
}: {
  count: number;
  current: number;
  onSelect: (page: number) => void;
  className?: string;
}) {
  if (count <= 1) return null;
  return (
    <nav
      aria-label="Pages"
      className={cn("relative flex w-8 shrink-0 flex-col items-center gap-3 py-2", className)}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-foreground/25"
      />
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onSelect(i)}
          aria-label={`Page ${i + 1}`}
          aria-current={i === current ? "page" : undefined}
          className={cn(
            "relative grid size-6 place-items-center rounded-full border text-[11px] font-medium tabular-nums transition-colors",
            i === current
              ? "border-primary bg-primary text-primary-foreground"
              : "border-foreground/25 bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground",
          )}
        >
          {i + 1}
        </button>
      ))}
    </nav>
  );
}

/** Rond numéroté posé sur le trait, à gauche d'un séparateur de page. */
export function PageBadge({ n, active }: { n: number; active?: boolean }) {
  return (
    <span
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-medium tabular-nums",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-foreground/25 bg-background text-muted-foreground",
      )}
    >
      {n}
    </span>
  );
}
