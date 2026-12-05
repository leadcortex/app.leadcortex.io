// frontend/components/layout/mobile-nav-bar-view.tsx
// Rendu visuel de la barre mobile (bulle ronde + barre en verre), partagé par la vraie barre
// et par l'aperçu modifiable des paramètres : les deux ont exactement le même look.
// Une pastille de verre marque la section active et se fait glisser au doigt.

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/core/utils";

export const NAV_ICON_STYLE: CSSProperties = {
  width: "clamp(20px, 5.5vw, 26px)",
  height: "clamp(20px, 5.5vw, 26px)",
};

const GLASS = cn(
  "border border-white/50 dark:border-white/10",
  "bg-white/55 dark:bg-white/[0.07]",
  "backdrop-blur-xl backdrop-saturate-[1.8]",
  "shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_8px_24px_-8px_rgba(0,0,0,0.22)]",
  "dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_24px_-8px_rgba(0,0,0,0.6)]",
);

/** Déplacement (px) à partir duquel un appui devient un glissement. */
const DRAG_THRESHOLD = 6;

export function MobileNavBarView({
  bubble,
  items,
  activeIndex = -1,
  bubbleLabel = "Section mise en avant",
}: {
  bubble: ReactNode | null;
  items: ReactNode[];
  activeIndex?: number;
  bubbleLabel?: string;
}) {
  const barRef = useRef<HTMLElement>(null);
  const startX = useRef<number | null>(null);
  const dragged = useRef(false);
  // position de la pastille sous le doigt, en nombre de cases (fractionnaire)
  const [dragPos, setDragPos] = useState<number | null>(null);
  // case visée au lâcher, le temps que la page change
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => setPending(null), [activeIndex]);
  useEffect(() => {
    if (pending === null) return;
    const t = setTimeout(() => setPending(null), 600);
    return () => clearTimeout(t);
  }, [pending]);

  const positionAt = (clientX: number) => {
    const rect = barRef.current!.getBoundingClientRect();
    const cell = rect.width / items.length;
    return Math.min(Math.max((clientX - rect.left) / cell - 0.5, 0), items.length - 1);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    startX.current = e.clientX;
    dragged.current = false;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (startX.current === null) return;
    if (!dragged.current) {
      if (Math.abs(e.clientX - startX.current) < DRAG_THRESHOLD) return;
      dragged.current = true;
      barRef.current!.setPointerCapture(e.pointerId);
    }
    setDragPos(positionAt(e.clientX));
  };

  const onPointerUp = (e: PointerEvent) => {
    startX.current = null;
    if (!dragged.current) return;
    const index = Math.round(positionAt(e.clientX));
    setDragPos(null);
    if (index === activeIndex) return;
    setPending(index);
    barRef.current!.querySelector<HTMLButtonElement>(`[data-cell="${index}"] button`)?.click();
  };

  const onPointerCancel = () => {
    startX.current = null;
    setDragPos(null);
  };

  const dragging = dragPos !== null;
  const pos = dragPos ?? pending ?? activeIndex;
  const hovered = dragging ? Math.round(dragPos) : -1;

  return (
    <div className="pointer-events-auto flex items-center gap-2">
      {bubble && (
        <nav
          aria-label={bubbleLabel}
          className={cn(
            "grid size-14 shrink-0 place-items-center overflow-hidden rounded-full",
            "transition-transform duration-150 ease-out active:scale-110 motion-reduce:transition-none",
            GLASS,
          )}
        >
          {bubble}
        </nav>
      )}

      <nav
        ref={barRef}
        aria-label="Navigation principale"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        // le clic natif qui suit un glissement ne doit rien ouvrir
        onClickCapture={(e) => {
          if (dragged.current && e.nativeEvent.isTrusted) {
            dragged.current = false;
            e.stopPropagation();
          }
        }}
        className={cn("h-14 flex-1 touch-none rounded-full px-1 select-none", GLASS)}
      >
        <div
          className="relative grid h-full items-stretch"
          style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
        >
          {pos >= 0 && (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-y-1 left-0 motion-reduce:transition-none",
                // rebond léger à l'arrivée ; suit le doigt sans retard pendant le glissement
                dragging
                  ? "transition-none"
                  : "transition-transform duration-500 ease-[cubic-bezier(0.34,1.45,0.64,1)]",
              )}
              style={{ width: `${100 / items.length}%`, transform: `translateX(${pos * 100}%)` }}
            >
              <span
                className={cn(
                  "block size-full rounded-full border",
                  "transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none",
                  dragging
                    ? "scale-x-[1.15] scale-y-[1.35] border-white/80 bg-white/30 shadow-[inset_0_0_12px_rgba(255,255,255,0.7),0_6px_18px_-4px_rgba(0,0,0,0.25)] dark:border-white/30 dark:bg-white/10 dark:shadow-[inset_0_0_12px_rgba(255,255,255,0.18),0_6px_18px_-4px_rgba(0,0,0,0.6)]"
                    : "border-transparent bg-foreground/[0.08] dark:bg-white/[0.12]",
                )}
              />
            </span>
          )}
          {items.map((item, i) => (
            <div
              key={i}
              data-cell={i}
              className={cn(
                "relative transition-transform duration-150 ease-out motion-reduce:transition-none",
                i === hovered && "scale-110",
              )}
            >
              {item}
            </div>
          ))}
        </div>
      </nav>
    </div>
  );
}
