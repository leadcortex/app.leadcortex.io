// frontend/components/common/global-drop-layer.tsx
// Dépôt de fichiers sur toute la page. Dès qu'un fichier entre dans la fenêtre, la zone
// choisie (voir drop-registry) s'éclaire avec l'illustration et « Déposer ici » ; le fichier
// lâché n'importe où lui est confié. Sans zone visible, un message l'indique.
//
// Fluidité : les zones sont mesurées une seule fois au début du glisser (et si la page défile
// ou change de taille) ; pendant le mouvement, le choix se fait sans lire le DOM, et l'état
// React ne change que si la zone choisie change. Le calque reste monté : il apparaît en fondu
// et glisse d'une zone à l'autre (transform), l'illustration est préchargée.

"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { cn } from "@/lib/core/utils";
import {
  acceptsFile,
  chooseDropTarget,
  collectVisibleTargets,
  setActiveDropId,
  type VisibleTarget,
} from "@/lib/files/drop-registry";

const ART = "/images/app/drop-files.svg";

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
const mimesOf = (e: DragEvent) =>
  Array.from(e.dataTransfer?.items ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => i.type.toLowerCase())
    .filter(Boolean);

/** glide : la zone change pendant le glisser → elle glisse ; sinon elle apparaît sur place. */
type View = { on: boolean; pick: VisibleTarget | null; glide: boolean };

export function GlobalDropLayer() {
  const [view, setView] = useState<View>({ on: false, pick: null, glide: false });
  const [mounted, setMounted] = useState(false);
  const last = useRef<VisibleTarget | null>(null);

  useEffect(() => {
    setMounted(true);
    // Préchargement : l'illustration est prête avant le premier glisser.
    const img = new Image();
    img.decoding = "async";
    img.src = ART;
    void img.decode?.().catch(() => {});

    let active = false;
    let depth = 0;
    let visible: VisibleTarget[] = [];
    let mimes: string[] = [];
    let current: VisibleTarget | null = null;
    let lastHit: EventTarget | null = null;
    let lastX = -1;
    let lastY = -1;
    let hideTimer = 0;

    const show = (next: VisibleTarget | null, first = false) => {
      const same =
        !first &&
        next?.target.id === current?.target.id &&
        next?.rect.left === current?.rect.left &&
        next?.rect.top === current?.rect.top &&
        next?.rect.width === current?.rect.width &&
        next?.rect.height === current?.rect.height;
      if (same) return;
      const glide = !first && !!current && !!next;
      current = next;
      if (next) last.current = next;
      setActiveDropId(next?.target.id ?? null);
      setView({ on: true, pick: next, glide });
    };

    const measure = () => {
      visible = collectVisibleTargets(mimes);
      show(chooseDropTarget(visible, lastX, lastY, lastHit));
    };

    const start = (e: DragEvent) => {
      window.clearTimeout(hideTimer);
      active = true;
      mimes = mimesOf(e);
      lastX = e.clientX;
      lastY = e.clientY;
      lastHit = e.target;
      visible = collectVisibleTargets(mimes);
      current = null;
      show(chooseDropTarget(visible, lastX, lastY, lastHit), true);
    };

    const end = () => {
      if (!active) return;
      active = false;
      depth = 0;
      current = null;
      setActiveDropId(null);
      setView((v) => ({ ...v, on: false }));
    };

    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      if (!active) start(e);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // Autorise le dépôt partout : le navigateur n'ouvre plus le fichier à la place de la page.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      if (!active) start(e);
      lastX = e.clientX;
      lastY = e.clientY;
      // Choix recalculé seulement quand le pointeur change d'élément (ou de zone proche).
      if (e.target !== lastHit || visible.length > 1) {
        lastHit = e.target;
        show(chooseDropTarget(visible, lastX, lastY, lastHit));
      }
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      // Quitter la fenêtre : le relâchement est différé d'un instant pour éviter un clignotement
      // quand le pointeur passe d'un élément à l'autre.
      if (depth === 0) {
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => depth === 0 && end(), 60);
      }
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      if (e.defaultPrevented) {
        end();
        return;
      }
      e.preventDefault();
      const chosen = current ?? chooseDropTarget(visible, e.clientX, e.clientY, e.target);
      const all = Array.from(e.dataTransfer?.files ?? []);
      end();
      if (!all.length) return;
      if (!chosen) {
        toast.info("Aucune zone de cette page n'accepte de fichiers.");
        return;
      }
      const ok = all.filter((f) => acceptsFile(chosen.target, f));
      if (!ok.length) {
        toast.error(`Ce format n'est pas accepté ${chosen.target.label}.`);
        return;
      }
      if (ok.length < all.length) {
        const n = all.length - ok.length;
        toast.info(`${n} fichier${n > 1 ? "s ignorés" : " ignoré"} : format non accepté.`);
      }
      if (chosen.scrolled)
        chosen.target.element()?.scrollIntoView({ behavior: "smooth", block: "center" });
      chosen.target.onFiles(chosen.target.single ? ok.slice(0, 1) : ok);
    };
    const onLayout = () => {
      if (active) measure();
    };

    window.addEventListener("dragenter", onEnter, true);
    window.addEventListener("dragover", onOver, true);
    window.addEventListener("dragleave", onLeave, true);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragend", end);
    window.addEventListener("blur", end);
    window.addEventListener("resize", onLayout);
    window.addEventListener("scroll", onLayout, { capture: true, passive: true });
    return () => {
      window.clearTimeout(hideTimer);
      window.removeEventListener("dragenter", onEnter, true);
      window.removeEventListener("dragover", onOver, true);
      window.removeEventListener("dragleave", onLeave, true);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragend", end);
      window.removeEventListener("blur", end);
      window.removeEventListener("resize", onLayout);
      window.removeEventListener("scroll", onLayout, true);
    };
  }, []);

  if (!mounted) return null;

  // Pendant le fondu de sortie, la dernière zone reste affichée.
  const shown = view.pick ?? (view.on ? null : last.current);
  const rect = shown?.rect;
  // Tout suit la taille de la zone : l'illustration prend ~55 % de la place disponible
  // (jusqu'à 440 px), le titre et la légende grandissent avec elle.
  const compact = !!rect && rect.height < 110;
  const art = rect ? Math.round(Math.min(440, rect.width * 0.6, (rect.height - 90) * 0.62)) : 0;
  const roomy = art >= 72;
  const clamp = (v: number, min: number, max: number) =>
    Math.round(Math.min(max, Math.max(min, v)));
  const titleSize = rect
    ? clamp(roomy ? 12 + art * 0.06 : Math.min(rect.width, rect.height) * 0.12, 13, 34)
    : 16;
  const labelSize = clamp(titleSize * 0.58, 11, 19);
  const empty = view.on && !view.pick;

  return createPortal(
    <div
      aria-live="polite"
      aria-hidden={!view.on}
      className="pointer-events-none fixed inset-0 z-[400]"
    >
      <div
        className={cn(
          "absolute left-0 top-0 flex items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-primary bg-background/90 p-3 shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_15%,transparent)]",
          view.glide
            ? "transition-[transform,width,height,opacity] duration-150 ease-out"
            : "transition-opacity duration-150 ease-out",
          "will-change-[transform,opacity] motion-reduce:transition-none",
          view.on && view.pick ? "opacity-100" : "opacity-0",
        )}
        style={
          rect
            ? {
                transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
                width: rect.width,
                height: rect.height,
              }
            : { width: 0, height: 0 }
        }
      >
        {shown && (
          <div
            className="flex flex-col items-center text-center"
            style={{ gap: compact ? 2 : clamp(titleSize * 0.35, 4, 12) }}
          >
            <img
              src={ART}
              alt=""
              draggable={false}
              decoding="sync"
              className={cn("opacity-90", !roomy && "hidden")}
              style={{ width: art, height: art }}
            />
            <p
              className="font-semibold leading-tight text-foreground"
              style={{ fontSize: titleSize, marginTop: roomy ? clamp(art * 0.04, 2, 14) : 0 }}
            >
              Déposer ici
            </p>
            {!compact && (
              <p className="leading-snug text-muted-foreground" style={{ fontSize: labelSize }}>
                {shown.target.label}
              </p>
            )}
          </div>
        )}
      </div>

      <div
        className={cn(
          "absolute inset-x-0 bottom-8 flex justify-center px-4 transition-opacity duration-150",
          empty ? "opacity-100" : "opacity-0",
        )}
      >
        <p className="rounded-full border border-border bg-background px-4 py-2 text-sm text-muted-foreground shadow-lg">
          Aucune zone de cette page n'accepte ce fichier
        </p>
      </div>
    </div>,
    document.body,
  );
}
