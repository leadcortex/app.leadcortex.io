// frontend/components/common/custom-select.tsx
// Liste de choix qui s'ouvre en menu déroulant sous son bouton (plus en fenêtre).
// Positionnée à la main au niveau de la page : la page ne bouge pas à l'ouverture
// et aucun tableau ou carte ne la coupe.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "@/components/icons";
import { cn } from "@/lib/core/utils";

export type CustomSelectOption = { value: string; label: string; description?: string };

type Props = {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  options: (string | CustomSelectOption)[];
  placeholder?: string;
  title?: string;
  variant?: "pill" | "field";
  trigger?: ReactNode;
  /** Classes en plus sur le bouton par défaut. */
  className?: string;
  /** Icône affichée avant la valeur (variante field). */
  icon?: ReactNode;
  id?: string;
  /** Ouvert dès l'affichage (éditeur de cellule). */
  defaultOpen?: boolean;
  /** Appelé à la fermeture du menu (choix, clic dehors, Échap). */
  onClose?: () => void;
};

const GAP = 6;
const MARGIN = 8;

function normalize(o: string | CustomSelectOption): CustomSelectOption {
  return typeof o === "string" ? { value: o, label: o } : o;
}

export function CustomSelect({
  label,
  value,
  onChange,
  options,
  placeholder = "Sélectionner",
  title,
  variant = "pill",
  trigger,
  className,
  icon,
  id,
  defaultOpen = false,
  onClose,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const wasOpen = useRef(open);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (wasOpen.current && !open) onCloseRef.current?.();
    wasOpen.current = open;
  }, [open]);
  const [pos, setPos] = useState<{ top: number; left: number; width?: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const opts = options.map(normalize);
  const current = opts.find((o) => o.value === value);
  const heading = title ?? (variant === "pill" ? label : undefined);

  const anchor = () =>
    (anchorRef.current?.firstElementChild as HTMLElement | null) ?? anchorRef.current;

  const place = useCallback(() => {
    const el = anchor();
    if (!el) return;
    const r = el.getBoundingClientRect();
    const panel = panelRef.current;
    const width = variant === "field" ? Math.max(r.width, 180) : undefined;
    const w = width ?? panel?.offsetWidth ?? 200;
    const h = panel?.offsetHeight ?? 0;
    const left = Math.max(MARGIN, Math.min(r.left, window.innerWidth - w - MARGIN));
    const below = r.bottom + GAP;
    const fitsBelow = below + h <= window.innerHeight - MARGIN;
    const top = fitsBelow || r.top - GAP - h < MARGIN ? below : r.top - GAP - h;
    setPos({ top, left, width });
  }, [variant]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  const ready = pos !== null;
  // À l'ouverture : la valeur choisie est visible dans la liste et prend le focus.
  useEffect(() => {
    if (!open || !ready) return;
    const list = listRef.current;
    const el = list?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (el && list) list.scrollTop = el.offsetTop - list.clientHeight / 2 + el.offsetHeight / 2;
    (el ?? list?.querySelector<HTMLButtonElement>('[role="option"]'))?.focus({
      preventScroll: true,
    });
  }, [open, ready]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (anchorRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // La fenêtre qui contient le menu (Tableur…) ne se ferme pas avec lui.
        e.preventDefault();
        setOpen(false);
        anchor()?.focus({ preventScroll: true });
      }
    };
    const onMove = () => place();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, place]);

  const toggle = () => {
    setPos(null);
    setOpen((v) => !v);
  };

  const moveFocus = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      items[Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    next?.focus();
  };

  const chevron = cn(
    "shrink-0 text-muted-foreground transition-transform duration-150",
    open && "rotate-180",
  );

  const defaultTrigger =
    variant === "pill" ? (
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs transition-colors hover:bg-surface",
          open && "border-primary/50",
          className,
        )}
      >
        {label && <span className="text-muted-foreground">{label}</span>}
        <span className="font-medium text-foreground">{current?.label ?? placeholder}</span>
        <ChevronDown className={cn("size-3", chevron)} />
      </button>
    ) : (
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex h-11 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/20",
          open && "border-primary/50 ring-2 ring-primary/20",
          className,
        )}
      >
        {icon && <span className="shrink-0 text-muted-foreground">{icon}</span>}
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            current ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {current?.label ?? placeholder}
        </span>
        <ChevronDown className={cn("size-4", chevron)} />
      </button>
    );

  return (
    <>
      <span
        ref={anchorRef}
        onClick={toggle}
        className={variant === "field" && !trigger ? "block" : "contents"}
      >
        {trigger ?? defaultTrigger}
      </span>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: "fixed",
              top: pos?.top ?? -9999,
              left: pos?.left ?? -9999,
              width: pos?.width,
              zIndex: 9999,
              visibility: pos ? "visible" : "hidden",
            }}
            className={cn(
              "rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-float animate-in fade-in-0 zoom-in-95",
              variant !== "field" && "min-w-[180px] max-w-[320px]",
            )}
          >
            {heading && (
              <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted-foreground">{heading}</p>
            )}
            <div
              ref={listRef}
              role="listbox"
              aria-label={heading}
              onKeyDown={moveFocus}
              className="relative max-h-64 overflow-y-auto overscroll-contain"
            >
              {opts.map((o) => {
                const selected = o.value === value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none transition-colors focus-visible:bg-surface",
                      selected ? "bg-primary/10 text-primary" : "text-foreground hover:bg-surface",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate", selected && "font-medium")}>
                        {o.label}
                      </span>
                      {o.description && (
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {o.description}
                        </span>
                      )}
                    </span>
                    {selected && <Check className="mt-0.5 size-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
