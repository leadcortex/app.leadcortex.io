// frontend/components/common/action-menu.tsx

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, type LucideIcon } from "@/components/icons";

export type ActionMenuItem = {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  tone?: "default" | "danger";
  separatorBefore?: boolean;
};

type Props = {
  items: ActionMenuItem[];
  align?: "left" | "right";
  className?: string;
  title?: string;
};

const GAP = 4;
const MARGIN = 8;

/**
 * Bouton « … » et son menu. Le menu est rendu au niveau de la page (portail) :
 * il n'est jamais coupé par un tableau ou une carte qui masque ce qui dépasse.
 */
export function ActionMenu({ items, align = "right", className = "", title = "Actions" }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!button) return;
    const r = button.getBoundingClientRect();
    const w = menu?.offsetWidth ?? 180;
    const h = menu?.offsetHeight ?? 0;
    let left = align === "right" ? r.right - w : r.left;
    left = Math.max(MARGIN, Math.min(left, window.innerWidth - w - MARGIN));
    const below = r.bottom + GAP;
    const fitsBelow = below + h <= window.innerHeight - MARGIN;
    const top = fitsBelow || r.top - GAP - h < MARGIN ? below : r.top - GAP - h;
    setPos({ top, left });
  }, [align]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (buttonRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    // Le menu suit son bouton quand la page ou le tableau défile.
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

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setPos(null);
          setOpen((v) => !v);
        }}
        className="p-1.5 rounded-lg border border-border hover:bg-surface transition-colors"
      >
        <MoreHorizontal className="size-3.5 md:size-4 text-muted-foreground" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: pos?.top ?? -9999,
              left: pos?.left ?? -9999,
              zIndex: 9999,
              visibility: pos ? "visible" : "hidden",
            }}
            className="min-w-[180px] rounded-lg border border-border bg-popover p-1 shadow-float animate-in fade-in-0 zoom-in-95"
          >
            {items.map((item, i) => (
              <div key={item.label}>
                {item.separatorBefore && i > 0 && <div className="my-1 h-px bg-border" />}
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-md text-left transition-colors ${
                    item.tone === "danger"
                      ? "text-destructive hover:bg-destructive/10"
                      : "hover:bg-surface"
                  }`}
                >
                  {item.icon && <item.icon className="size-3.5" />}
                  {item.label}
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

export default ActionMenu;
