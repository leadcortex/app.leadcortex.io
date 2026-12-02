// frontend/hooks/use-virtual-keyboard.ts

import { useEffect, useRef, useState } from "react";

const KEYBOARD_OPEN_THRESHOLD = 150;

const REMEASURE_DELAYS = [50, 150, 350, 600];

export function useVirtualKeyboard() {
  const [inset, setInset] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [viewportHeight, setViewportHeight] = useState(
    typeof window === "undefined" ? 800 : window.innerHeight,
  );

  const rafRef = useRef<number | null>(null);
  const timeoutsRef = useRef<number[]>([]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const measure = () => {
      const diff = window.innerHeight - vv.height - vv.offsetTop;
      const next = Math.max(0, Math.round(diff));
      setInset(next);
      setIsOpen(next > KEYBOARD_OPEN_THRESHOLD);
      setViewportHeight(Math.round(vv.height));
    };

    const scheduleMeasure = () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(measure);
    };

    const onFocusOut = () => {
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutsRef.current = REMEASURE_DELAYS.map((delay) => window.setTimeout(measure, delay));
    };

    vv.addEventListener("resize", scheduleMeasure);
    vv.addEventListener("scroll", scheduleMeasure);
    document.addEventListener("focusout", onFocusOut);
    measure();

    return () => {
      vv.removeEventListener("resize", scheduleMeasure);
      vv.removeEventListener("scroll", scheduleMeasure);
      document.removeEventListener("focusout", onFocusOut);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  return { inset, isOpen, viewportHeight };
}

export function useKeyboardInset() {
  return useVirtualKeyboard().inset;
}

/**
 * Suit le clavier du téléphone pour toute l'app (monté une fois dans AppShell).
 *
 * Écrit sur <html> :
 *  - `--vv-top` / `--vv-height` : la zone réellement visible au-dessus du clavier ;
 *  - `--kb-inset` : la hauteur du clavier ;
 *  - `data-kb-open` quand le clavier est ouvert.
 *
 * Les feuilles du bas (`.kb-overlay`, `.kb-sheet`, voir styles.css) se calent sur
 * cette zone : le champ reste collé juste au-dessus du clavier, l'écran ne saute
 * plus, et quand le champ grandit (plusieurs lignes, fichier joint) c'est la
 * liste au-dessus qui rétrécit. Au départ du clavier, on remet la page en place
 * (iOS la laisse parfois décalée).
 */
export function useKeyboardViewportVars() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    let timers: number[] = [];

    const apply = () => {
      raf = 0;
      // Zoom avec deux doigts : la zone visible rétrécit aussi, ce n'est pas le clavier.
      const zoomed = vv.scale > 1.01;
      const kb = zoomed
        ? 0
        : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty("--vv-top", `${zoomed ? 0 : Math.round(vv.offsetTop)}px`);
      root.style.setProperty(
        "--vv-height",
        `${zoomed ? window.innerHeight : Math.round(vv.height)}px`,
      );
      root.style.setProperty("--kb-inset", `${kb}px`);
      if (kb > KEYBOARD_OPEN_THRESHOLD) root.dataset.kbOpen = "";
      else delete root.dataset.kbOpen;
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };

    const isField = (el: EventTarget | null): el is HTMLElement =>
      el instanceof HTMLElement &&
      (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

    const onFocusIn = (e: FocusEvent) => {
      if (!isField(e.target)) return;
      const field = e.target;
      timers.forEach((id) => window.clearTimeout(id));
      // Une fois le clavier ouvert, on ne bouge que la liste qui contient le champ,
      // jamais la page entière.
      timers = REMEASURE_DELAYS.map((d) =>
        window.setTimeout(() => {
          apply();
          if (document.activeElement === field) field.scrollIntoView({ block: "nearest" });
          if (window.scrollY !== 0) window.scrollTo(0, 0);
        }, d),
      );
    };
    const onFocusOut = () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers = REMEASURE_DELAYS.map((d) =>
        window.setTimeout(() => {
          apply();
          if (!isField(document.activeElement) && window.scrollY !== 0) window.scrollTo(0, 0);
        }, d),
      );
    };

    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    apply();

    return () => {
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      if (raf) cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
      for (const v of ["--vv-top", "--vv-height", "--kb-inset"]) root.style.removeProperty(v);
      delete root.dataset.kbOpen;
    };
  }, []);
}
