// frontend/components/common/context-menu.tsx

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, type LucideIcon } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { clampMenuPosition } from "@/lib/core/viewport-position";

export type ContextMenuItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  shortcut?: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  separatorBefore?: boolean;
  /** Sous-menu (ex. « Déplacer vers › Page 2 ») : s'ouvre au survol ou au clic. */
  children?: ContextMenuItem[];
};

export type ContextMenuSection = {
  id: string;
  label?: string;
  items: ContextMenuItem[];
};

export type ContextMenuProps = {
  open: boolean;
  position: { x: number; y: number };
  sections: ContextMenuSection[];
  onClose: () => void;
  width?: number;
  height?: number;
  title?: string;
};

export function ContextMenu({
  open,
  position,
  sections,
  onClose,
  width = 240,
  title,
}: ContextMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [finalPosition, setFinalPosition] = useState<{ top: number; left: number } | null>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<{
    id: string;
    items: ContextMenuItem[];
    top: number;
    left: number;
  } | null>(null);
  const openSub = (item: ContextMenuItem, el: HTMLElement) => {
    if (!item.children?.length) return setSub(null);
    const r = el.getBoundingClientRect();
    const w = 220;
    const h = Math.min(item.children.length * 36 + 8, window.innerHeight * 0.7);
    const fitsRight = r.right + w + 8 <= window.innerWidth;
    const fitsLeft = r.left - w - 4 >= 8;
    // Petit écran (téléphone) : pas de place à côté, le sous-menu s'ouvre sous l'entrée.
    const left = fitsRight
      ? r.right + 4
      : fitsLeft
        ? r.left - w - 4
        : Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const below = !fitsRight && !fitsLeft;
    const top = Math.max(8, Math.min(below ? r.bottom + 4 : r.top - 4, window.innerHeight - h - 8));
    setSub({ id: item.id, items: item.children, top, left });
  };
  const choose = (item: ContextMenuItem) => {
    if (item.disabled) return;
    onClose();
    requestAnimationFrame(() => item.onSelect());
  };

  useLayoutEffect(() => {
    if (!open) {
      setFinalPosition(null);
      return;
    }
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setFinalPosition(clampMenuPosition(position.x, position.y, rect.width, rect.height));
  }, [open, position.x, position.y]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || subRef.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      const first = panelRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      first?.focus({ preventScroll: true });
    }, 10);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) setSub(null);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <>
      <div
        ref={panelRef}
        role="menu"
        aria-label={title ?? "Menu contextuel"}
        style={{
          position: "fixed",
          top: finalPosition?.top ?? position.y,
          left: finalPosition?.left ?? position.x,
          width,
          zIndex: 9999,
          visibility: finalPosition ? "visible" : "hidden",
        }}
        className={cn(
          "max-h-[min(70vh,420px)] overflow-y-auto overscroll-contain",
          "rounded-xl border border-border bg-popover p-1",
          "shadow-float",
          "animate-in fade-in-0 zoom-in-95 duration-100",
        )}
        onContextMenu={(e) => e.preventDefault()}
      >
        {title && (
          <p className="px-2.5 pb-1 pt-1 text-xs font-medium text-muted-foreground">{title}</p>
        )}

        {sections.map((section, si) => {
          if (section.items.length === 0) return null;
          return (
            <div key={section.id} className={cn(si > 0 && "mt-1 border-t border-border/60 pt-1")}>
              {section.label && (
                <p className="px-2.5 pb-1 pt-1 text-xs font-medium text-muted-foreground">
                  {section.label}
                </p>
              )}
              {section.items.map((item, ii) => {
                const Icon = item.icon;
                return (
                  <div key={item.id}>
                    {item.separatorBefore && ii > 0 && <div className="my-1 h-px bg-border/60" />}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      aria-haspopup={item.children?.length ? "menu" : undefined}
                      aria-expanded={item.children?.length ? sub?.id === item.id : undefined}
                      onMouseEnter={(e) => openSub(item, e.currentTarget)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowRight" && item.children?.length) {
                          e.preventDefault();
                          openSub(item, e.currentTarget);
                          window.setTimeout(
                            () =>
                              subRef.current
                                ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
                                ?.focus(),
                            10,
                          );
                        }
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (item.children?.length) return openSub(item, e.currentTarget);
                        choose(item);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                        "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        item.disabled
                          ? "cursor-not-allowed opacity-40"
                          : item.tone === "danger"
                            ? "text-destructive hover:bg-destructive/10 focus:bg-destructive/10"
                            : "text-foreground hover:bg-secondary/60 focus:bg-secondary/60",
                      )}
                    >
                      {Icon ? (
                        <Icon
                          className={cn(
                            "size-3.5 shrink-0",
                            item.tone === "danger" ? "text-destructive" : "text-muted-foreground",
                          )}
                          strokeWidth={1.8}
                        />
                      ) : (
                        <span className="size-3.5 shrink-0" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.children?.length ? (
                        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : null}
                      {item.shortcut && (
                        <kbd className="shrink-0 rounded border border-border bg-surface/60 px-1 py-0.5 font-mono text-[9.5px] text-muted-foreground">
                          {item.shortcut}
                        </kbd>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {sub && (
        <div
          ref={subRef}
          role="menu"
          style={{ position: "fixed", top: sub.top, left: sub.left, width: 220, zIndex: 10000 }}
          className="max-h-[70vh] overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover p-1 shadow-float animate-in fade-in-0 duration-100"
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setSub(null);
            }
          }}
        >
          {sub.items.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.id}>
                {item.separatorBefore && <div className="my-1 h-px bg-border/60" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    choose(item);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    item.disabled
                      ? "cursor-not-allowed opacity-40"
                      : "text-foreground hover:bg-secondary/60 focus:bg-secondary/60",
                  )}
                >
                  {Icon ? (
                    <Icon className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
                  ) : (
                    <span className="size-3.5 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>,
    document.body,
  );
}
