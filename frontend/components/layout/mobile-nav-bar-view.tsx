// frontend/components/layout/mobile-nav-bar-view.tsx
// Rendu visuel de la barre mobile (bulle ronde + barre en verre), partagé par la vraie barre
// et par l'aperçu modifiable des paramètres : les deux ont exactement le même look.
// Une pastille de verre marque la section active et se fait glisser au doigt ;
// soulevée, elle devient une loupe qui montre les icônes en vert et agrandies.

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
/** Appui maintenu (ms) qui soulève la bulle sans avoir à bouger. */
const HOLD_DELAY = 180;
/** Grossissement des icônes sous la loupe. */
const ZOOM = 1.2;
/** Débord de la loupe : de chaque côté (en cases), et en hauteur (px). */
const SPREAD = 0.3;
const BLEED = 8;

export function MobileNavBarView({
  bubble,
  items,
  lensItems,
  activeIndex = -1,
  bubbleLabel = "Section mise en avant",
}: {
  bubble: ReactNode | null;
  items: ReactNode[];
  /** Icônes seules, vues à travers la loupe (une par case). */
  lensItems?: ReactNode[];
  activeIndex?: number;
  bubbleLabel?: string;
}) {
  const barRef = useRef<HTMLElement>(null);
  const startX = useRef<number | null>(null);
  const dragged = useRef(false);
  const moved = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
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
  useEffect(() => () => clearTimeout(holdTimer.current), []);

  const positionAt = (clientX: number) => {
    const rect = barRef.current!.getBoundingClientRect();
    const width = rect.width / items.length;
    return Math.min(Math.max((clientX - rect.left) / width - 0.5, 0), items.length - 1);
  };

  const lift = (pointerId: number, clientX: number) => {
    clearTimeout(holdTimer.current);
    dragged.current = true;
    barRef.current!.setPointerCapture(pointerId);
    setDragPos(positionAt(clientX));
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const { pointerId, clientX } = e;
    startX.current = clientX;
    dragged.current = false;
    moved.current = false;
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => lift(pointerId, clientX), HOLD_DELAY);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (startX.current === null) return;
    if (Math.abs(e.clientX - startX.current) >= DRAG_THRESHOLD) moved.current = true;
    if (!dragged.current) {
      if (moved.current) lift(e.pointerId, e.clientX);
      return;
    }
    setDragPos(positionAt(e.clientX));
  };

  const onPointerUp = (e: PointerEvent) => {
    startX.current = null;
    clearTimeout(holdTimer.current);
    if (!dragged.current) return;
    const index = Math.round(positionAt(e.clientX));
    setDragPos(null);
    // glissé puis ramené à sa place : rien à ouvrir. Simple appui long : on ouvre.
    if (moved.current && index === activeIndex) return;
    setPending(index);
    barRef.current!.querySelector<HTMLButtonElement>(`[data-cell="${index}"] button`)?.click();
  };

  const onPointerCancel = () => {
    startX.current = null;
    clearTimeout(holdTimer.current);
    setDragPos(null);
  };

  const dragging = dragPos !== null;
  const pos = dragPos ?? pending ?? activeIndex;
  const columns = { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` };
  const cell = 100 / items.length;
  const percent = (n: number) => `${(n * cell).toFixed(3)}%`;
  // bords de la loupe, mesurés depuis la gauche de la rangée
  const lensLeft = percent(pos - SPREAD);
  const lensRight = percent(pos + 1 + SPREAD);
  const lensBox: CSSProperties = {
    left: lensLeft,
    width: percent(1 + 2 * SPREAD),
    top: -BLEED,
    bottom: -BLEED,
  };
  const lensClip = `inset(-${BLEED}px ${percent(items.length - pos - 1 - SPREAD)} -${BLEED}px ${lensLeft} round 999px)`;
  // la rangée normale est effacée sous la loupe pour ne pas voir double
  const hole = `linear-gradient(to right, #000 ${lensLeft}, transparent ${lensLeft}, transparent ${lensRight}, #000 ${lensRight})`;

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
        onContextMenu={(e) => e.preventDefault()}
        // le clic natif qui suit un glissement ne doit rien ouvrir
        onClickCapture={(e) => {
          if (dragged.current && e.nativeEvent.isTrusted) {
            dragged.current = false;
            e.stopPropagation();
          }
        }}
        className={cn("h-14 flex-1 touch-none rounded-full px-1 select-none", GLASS)}
      >
        <div className="relative h-full">
          {pos >= 0 && !dragging && (
            <span
              aria-hidden
              // rebond léger à l'arrivée
              className="pointer-events-none absolute inset-y-1 left-0 transition-transform duration-500 ease-[cubic-bezier(0.34,1.45,0.64,1)] motion-reduce:transition-none"
              style={{ width: `${cell}%`, transform: `translateX(${pos * 100}%)` }}
            >
              <span className="block size-full rounded-full bg-foreground/[0.08] dark:bg-white/[0.12]" />
            </span>
          )}

          <div
            className="grid h-full items-stretch"
            style={{ ...columns, ...(dragging && { maskImage: hole, WebkitMaskImage: hole }) }}
          >
            {items.map((item, i) => (
              <div key={i} data-cell={i} className="relative">
                {item}
              </div>
            ))}
          </div>

          {dragging && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 animate-in fade-in duration-150"
            >
              {/* verre de la loupe */}
              <span
                className="absolute rounded-full bg-white/70 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.28)] dark:bg-white/10"
                style={lensBox}
              />
              {/* icônes vertes, grossies depuis le centre de la loupe */}
              <div className="absolute inset-0" style={{ clipPath: lensClip }}>
                <div
                  className="grid h-full text-primary"
                  style={{
                    ...columns,
                    transform: `scale(${ZOOM})`,
                    transformOrigin: `${percent(pos + 0.5)} 50%`,
                  }}
                >
                  {lensItems?.map((icon, i) => (
                    <span key={i} className="grid place-items-center">
                      {icon}
                    </span>
                  ))}
                </div>
              </div>
              {/* bord du verre : reflets irisés comme une lentille */}
              <span
                className="absolute rounded-full border border-white/80 shadow-[inset_0_0_10px_rgba(255,255,255,0.8),inset_7px_0_9px_-7px_rgba(40,170,255,0.75),inset_-7px_0_9px_-7px_rgba(255,70,170,0.65),inset_0_-6px_8px_-6px_rgba(255,200,40,0.65),inset_0_6px_8px_-6px_rgba(120,90,255,0.45)] dark:border-white/30"
                style={lensBox}
              />
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}
