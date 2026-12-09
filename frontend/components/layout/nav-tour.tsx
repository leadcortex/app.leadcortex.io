// frontend/components/layout/nav-tour.tsx
// Visite guidée de la barre de navigation : une bulle avec flèche à côté de chaque section.
// Textes dans frontend/lib/onboarding/nav-tour-steps.ts. Relancer : startNavTour().

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { NAV_TOUR_STEPS, NAV_TOUR_STORAGE_KEY, type NavTourStep } from "@/lib/onboarding/nav-tour-steps";

const tour = { open: false };
const listeners = new Set<() => void>();
const setOpen = (open: boolean) => {
  tour.open = open;
  listeners.forEach((l) => l());
};

export function startNavTour() {
  setOpen(true);
}

function finish() {
  try {
    window.localStorage.setItem(NAV_TOUR_STORAGE_KEY, "1");
  } catch {
    // stockage indisponible : la visite se relancera, sans gravité
  }
  setOpen(false);
}

const isDesktop = () => window.matchMedia("(min-width: 768px)").matches;

function findTarget(step: NavTourStep): HTMLElement | null {
  const selector = isDesktop()
    ? step.to && `aside[data-sidebar="app"] a[href="${step.to}"]`
    : step.mobileKey && `[data-mobile-nav-key="${step.mobileKey}"]`;
  const el = selector ? document.querySelector<HTMLElement>(selector) : null;
  return el && el.getBoundingClientRect().width > 0 ? el : null;
}

const MARGIN = 8;
const GAP = 12;
const ARROW = 10;

type Place = { top: number; left: number; side: "left" | "right" | "top" | "bottom"; arrow: number };

// Choisit le côté qui tient à l'écran, puis cale la bulle dans la fenêtre.
function place(rect: DOMRect, w: number, h: number): Place {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x: number) => Math.min(Math.max(MARGIN, x), vw - w - MARGIN);
  const clampY = (y: number) => Math.min(Math.max(MARGIN, y), vh - h - MARGIN);
  const order = isDesktop()
    ? (["right", "left", "bottom", "top"] as const)
    : rect.top > vh / 2
      ? (["top", "bottom"] as const)
      : (["bottom", "top"] as const);
  const fits = {
    right: vw - rect.right - GAP - MARGIN >= w,
    left: rect.left - GAP - MARGIN >= w,
    bottom: vh - rect.bottom - GAP - MARGIN >= h,
    top: rect.top - GAP - MARGIN >= h,
  };
  const side = order.find((s) => fits[s]) ?? order[0];
  if (side === "left" || side === "right") {
    const top = clampY(rect.top + rect.height / 2 - h / 2);
    const left = side === "right" ? rect.right + GAP : rect.left - GAP - w;
    return { top, left, side, arrow: rect.top + rect.height / 2 - top };
  }
  const left = clampX(rect.left + rect.width / 2 - w / 2);
  const top = side === "bottom" ? rect.bottom + GAP : rect.top - GAP - h;
  return { top, left, side, arrow: rect.left + rect.width / 2 - left };
}

export function NavTour() {
  const open = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    () => tour.open,
    () => false,
  );

  // Première visite : lancement automatique, une seule fois.
  useEffect(() => {
    let done = true;
    try {
      done = window.localStorage.getItem(NAV_TOUR_STORAGE_KEY) === "1";
    } catch {
    // stockage indisponible : la visite se relancera, sans gravité
  }
    if (done) return;
    const id = window.setTimeout(startNavTour, 800);
    return () => window.clearTimeout(id);
  }, []);

  return open ? <TourBubble /> : null;
}

function TourBubble() {
  const [steps, setSteps] = useState<NavTourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState<Place | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const found = NAV_TOUR_STEPS.filter((s) => findTarget(s));
    if (found.length === 0) finish();
    else setSteps(found);
  }, []);

  const step = steps?.[index];

  const reposition = useCallback(() => {
    const target = step && findTarget(step);
    const bubble = bubbleRef.current;
    if (!target || !bubble) return;
    const r = target.getBoundingClientRect();
    setRect(r);
    setPos(place(r, bubble.offsetWidth, bubble.offsetHeight));
  }, [step]);

  useLayoutEffect(() => {
    reposition();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [reposition]);

  useEffect(() => {
    nextRef.current?.focus();
  }, [index, steps]);

  // Échap quitte la visite : rien d'autre n'est déclenché.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!steps || !step) return null;
  const last = index === steps.length - 1;
  const arrowSide = pos && { right: "left", left: "right", top: "bottom", bottom: "top" }[pos.side];

  return createPortal(
    <>
      {rect && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[90] rounded-lg ring-2 ring-primary"
          style={{ top: rect.top - 2, left: rect.left - 2, width: rect.width + 4, height: rect.height + 4 }}
        />
      )}
      <div
        ref={bubbleRef}
        role="dialog"
        aria-label="Visite guidée"
        className="fixed z-[91] w-[min(320px,calc(100vw-16px))] rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-[0_20px_60px_-15px_rgba(0,0,0,0.35)]"
        style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? "visible" : "hidden" }}
      >
        {pos && arrowSide && (
          <span
            aria-hidden
            className="absolute size-[10px] rotate-45 border-border bg-popover"
            style={{
              [arrowSide]: -ARROW / 2 - 0.5,
              ...(arrowSide === "left" || arrowSide === "right"
                ? { top: pos.arrow - ARROW / 2 }
                : { left: pos.arrow - ARROW / 2 }),
              borderWidth: 1,
              borderStyle: "solid",
              // On ne garde que les deux bords qui dépassent de la bulle.
              ...{
                left: { borderRightColor: "transparent", borderTopColor: "transparent" },
                right: { borderLeftColor: "transparent", borderBottomColor: "transparent" },
                top: { borderRightColor: "transparent", borderBottomColor: "transparent" },
                bottom: { borderLeftColor: "transparent", borderTopColor: "transparent" },
              }[arrowSide],
            }}
          />
        )}
        <div aria-live="polite">
          <p className="text-sm font-semibold">{step.title}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{step.text}</p>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto text-xs tabular-nums text-muted-foreground">
            {index + 1} / {steps.length}
          </span>
          {!last && (
            <Button type="button" variant="ghost" size="sm" onClick={finish}>
              Passer
            </Button>
          )}
          {index > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => setIndex(index - 1)}>
              Précédent
            </Button>
          )}
          <Button
            ref={nextRef}
            type="button"
            size="sm"
            onClick={() => (last ? finish() : setIndex(index + 1))}
          >
            {last ? "Terminer" : "Suivant"}
          </Button>
        </div>
      </div>
    </>,
    document.body,
  );
}
