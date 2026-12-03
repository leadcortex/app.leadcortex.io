// frontend/components/file-viewer/vector-editor.tsx
// Éditeur vectoriel pour les fichiers SVG, inspiré des logiciels d'illustration :
//   flèche noire (V) : sélectionne, déplace, redimensionne, fait pivoter des objets entiers ;
//   flèche blanche (A) : déplace les points d'ancrage et les poignées d'un tracé ;
//   plume (P), crayon (N), segment (\), rectangle (M), ellipse (L), étoile, texte (T),
//   pipette (I), main (H).
// Panneau : fond, contour, épaisseur, opacité, position et taille, alignement,
// premier plan / arrière-plan, grouper, dupliquer, supprimer.

"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Redo2, SlidersHorizontal, Trash2, Undo2, X } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { endOf, parsePath, serializePath, type Seg } from "./svg-path";
import {
  AlignObjIcon,
  BackIcon,
  DirectSelectIcon,
  DuplicateIcon,
  EllipseIcon,
  FrontIcon,
  GroupIcon,
  HandIcon,
  LineIcon,
  PenNibIcon,
  PencilIcon,
  PipetteIcon,
  RectIcon,
  SelectIcon,
  StarIcon,
  TextIcon,
  UngroupIcon,
} from "./tool-icons";
import { ColorGrid, Divider, ToolButton } from "./viewer-ui";
import type { UndoSink } from "./use-undo-sink";

type VTool =
  | "select"
  | "direct"
  | "pen"
  | "pencil"
  | "line"
  | "rect"
  | "ellipse"
  | "star"
  | "text"
  | "pipette"
  | "hand";
type G = SVGGraphicsElement;

const NS = "http://www.w3.org/2000/svg";
const SHAPES = new Set([
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "image",
  "use",
]);
const NON_GRAPHIC = new Set([
  "defs",
  "style",
  "title",
  "desc",
  "metadata",
  "script",
  "lineargradient",
  "radialgradient",
  "clippath",
  "mask",
  "pattern",
  "filter",
  "symbol",
  "marker",
]);

const TOOLS: {
  id: VTool;
  label: string;
  key: string;
  icon: (p: { className?: string }) => React.ReactNode;
}[] = [
  { id: "select", label: "Sélection (flèche noire)", key: "V", icon: SelectIcon },
  { id: "direct", label: "Sélection directe (flèche blanche)", key: "A", icon: DirectSelectIcon },
  { id: "pen", label: "Plume", key: "P", icon: PenNibIcon },
  { id: "pencil", label: "Crayon", key: "N", icon: PencilIcon },
  { id: "line", label: "Segment", key: "\\", icon: LineIcon },
  { id: "rect", label: "Rectangle", key: "M", icon: RectIcon },
  { id: "ellipse", label: "Ellipse", key: "L", icon: EllipseIcon },
  { id: "star", label: "Étoile", key: "S", icon: StarIcon },
  { id: "text", label: "Texte", key: "T", icon: TextIcon },
  { id: "pipette", label: "Pipette", key: "I", icon: PipetteIcon },
  { id: "hand", label: "Main", key: "H", icon: HandIcon },
];

const pt = (x: number, y: number) => new DOMPoint(x, y);
const round = (n: number) => Math.round(n * 100) / 100;

function sanitize(root: Element) {
  root
    .querySelectorAll("script, foreignObject, iframe, object, embed")
    .forEach((el) => el.remove());
  for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      const n = attr.name.toLowerCase();
      if (n.startsWith("on")) el.removeAttribute(attr.name);
      if ((n === "href" || n === "xlink:href") && /^\s*javascript:/i.test(attr.value))
        el.removeAttribute(attr.name);
    }
  }
}

function toLocal(el: Element, x: number, y: number) {
  const m = (el as G).getScreenCTM();
  return m ? pt(x, y).matrixTransform(m.inverse()) : pt(x, y);
}
function toScreen(el: Element, x: number, y: number) {
  const m = (el as G).getScreenCTM();
  return m ? pt(x, y).matrixTransform(m) : pt(x, y);
}
/** Décalage écran (dx, dy) exprimé dans le repère du parent de `el`. */
function parentDelta(el: Element, dx: number, dy: number) {
  const parent = el.parentNode as Element;
  const a = toLocal(parent, 0, 0);
  const b = toLocal(parent, dx, dy);
  return { x: b.x - a.x, y: b.y - a.y };
}

type Box = { x: number; y: number; w: number; h: number };
const rectOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
const union = (boxes: Box[]): Box | null => {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  };
};

function hexOf(value: string): string | null {
  if (!value || value === "none" || value.startsWith("url(")) return null;
  const m = value.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
  if (m) {
    if (m[4] !== undefined && Number(m[4]) === 0) return null;
    return `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
  }
  return value.startsWith("#") ? value : null;
}

function leaves(els: Element[]): Element[] {
  return els.flatMap((el) =>
    el.tagName.toLowerCase() === "g" ? leaves(Array.from(el.children)) : [el],
  );
}

/** Points modifiables (sélection directe) d'une forme, dans son repère local. */
type EditPoint = { x: number; y: number; kind: "anchor" | "ctrl"; owner?: number };
function editPoints(el: Element): EditPoint[] {
  const n = (a: string) => Number(el.getAttribute(a) ?? 0);
  switch (el.tagName.toLowerCase()) {
    case "rect": {
      const [x, y, w, h] = [n("x"), n("y"), n("width"), n("height")];
      return [
        { x, y, kind: "anchor" },
        { x: x + w, y, kind: "anchor" },
        { x: x + w, y: y + h, kind: "anchor" },
        { x, y: y + h, kind: "anchor" },
      ];
    }
    case "circle":
    case "ellipse": {
      const cx = n("cx");
      const cy = n("cy");
      const rx = el.tagName.toLowerCase() === "circle" ? n("r") : n("rx");
      const ry = el.tagName.toLowerCase() === "circle" ? n("r") : n("ry");
      return [
        { x: cx + rx, y: cy, kind: "anchor" },
        { x: cx, y: cy + ry, kind: "anchor" },
        { x: cx - rx, y: cy, kind: "anchor" },
        { x: cx, y: cy - ry, kind: "anchor" },
      ];
    }
    case "line":
      return [
        { x: n("x1"), y: n("y1"), kind: "anchor" },
        { x: n("x2"), y: n("y2"), kind: "anchor" },
      ];
    case "polyline":
    case "polygon": {
      const nums = (el.getAttribute("points") ?? "")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      const out: EditPoint[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2)
        out.push({ x: nums[i]!, y: nums[i + 1]!, kind: "anchor" });
      return out;
    }
    case "text":
      return [{ x: n("x"), y: n("y"), kind: "anchor" }];
    case "path": {
      const segs = parsePath(el.getAttribute("d") ?? "");
      const out: EditPoint[] = [];
      segs.forEach((s, i) => {
        if (s.c === "C") {
          out.push({ x: s.v[0], y: s.v[1], kind: "ctrl", owner: i - 1 });
          out.push({ x: s.v[2], y: s.v[3], kind: "ctrl", owner: i });
        } else if (s.c === "Q") out.push({ x: s.v[0], y: s.v[1], kind: "ctrl", owner: i });
        const end = endOf(s);
        if (end) out.push({ x: end[0], y: end[1], kind: "anchor", owner: i });
      });
      return out;
    }
    default:
      return [];
  }
}

/** Déplace le point `index` (dans la liste d'editPoints) en (x, y), dans le repère local. */
function movePoint(el: Element, index: number, x: number, y: number, original: string) {
  const tag = el.tagName.toLowerCase();
  const set = (a: string, v: number) => el.setAttribute(a, String(round(v)));
  const n = (a: string) => Number(el.getAttribute(a) ?? 0);
  if (tag === "rect") {
    const pts = editPoints(el);
    const opp = pts[(index + 2) % 4]!;
    set("x", Math.min(x, opp.x));
    set("y", Math.min(y, opp.y));
    set("width", Math.abs(x - opp.x));
    set("height", Math.abs(y - opp.y));
  } else if (tag === "circle") {
    set("r", Math.hypot(x - n("cx"), y - n("cy")));
  } else if (tag === "ellipse") {
    if (index % 2 === 0) set("rx", Math.abs(x - n("cx")));
    else set("ry", Math.abs(y - n("cy")));
  } else if (tag === "line") {
    set(index === 0 ? "x1" : "x2", x);
    set(index === 0 ? "y1" : "y2", y);
  } else if (tag === "polyline" || tag === "polygon") {
    const nums = (el.getAttribute("points") ?? "")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    nums[index * 2] = round(x);
    nums[index * 2 + 1] = round(y);
    const pairs: string[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pairs.push(`${nums[i]},${nums[i + 1]}`);
    el.setAttribute("points", pairs.join(" "));
  } else if (tag === "text") {
    set("x", x);
    set("y", y);
  } else if (tag === "path") {
    // On repart du tracé d'origine du geste pour éviter les dérives.
    const segs = parsePath(original);
    let k = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]!;
      const slots: {
        set: (px: number, py: number) => void;
        get: () => [number, number];
        anchor: boolean;
      }[] = [];
      if (s.c === "C") {
        slots.push({
          get: () => [s.v[0], s.v[1]],
          set: (a, b) => ((s.v[0] = a), (s.v[1] = b)),
          anchor: false,
        });
        slots.push({
          get: () => [s.v[2], s.v[3]],
          set: (a, b) => ((s.v[2] = a), (s.v[3] = b)),
          anchor: false,
        });
      } else if (s.c === "Q")
        slots.push({
          get: () => [s.v[0], s.v[1]],
          set: (a, b) => ((s.v[0] = a), (s.v[1] = b)),
          anchor: false,
        });
      const end = endOf(s);
      if (end) {
        const ix = s.c === "C" ? 4 : s.c === "Q" ? 2 : s.c === "A" ? 5 : 0;
        slots.push({
          get: () => [s.v[ix] as number, s.v[ix + 1] as number],
          set: (a, b) => (((s.v as number[])[ix] = a), ((s.v as number[])[ix + 1] = b)),
          anchor: true,
        });
      }
      for (const slot of slots) {
        if (k === index) {
          const [ox, oy] = slot.get();
          slot.set(x, y);
          if (slot.anchor) {
            // Les poignées attachées à l'ancre la suivent.
            const dx = x - ox;
            const dy = y - oy;
            if (s.c === "C") {
              s.v[2] += dx;
              s.v[3] += dy;
            }
            const next = segs[i + 1];
            if (next?.c === "C") {
              next.v[0] += dx;
              next.v[1] += dy;
            }
          }
          el.setAttribute("d", serializePath(segs));
          return;
        }
        k++;
      }
    }
  }
}

function starPoints(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${round(cx + rad * Math.cos(a))},${round(cy + rad * Math.sin(a))}`);
  }
  return pts.join(" ");
}

type Gesture =
  | { kind: "move"; els: Element[]; orig: string[]; sx: number; sy: number; moved: boolean }
  | { kind: "scale"; els: Element[]; orig: string[]; box: Box; hx: number; hy: number }
  | { kind: "rotate"; els: Element[]; orig: string[]; cx: number; cy: number; a0: number }
  | { kind: "marquee"; sx: number; sy: number; x: number; y: number; add: boolean }
  | { kind: "point"; el: Element; index: number; original: string }
  | { kind: "draw"; el: Element; sx: number; sy: number; tool: VTool }
  | { kind: "pencil"; el: SVGPathElement; pts: [number, number][] }
  | { kind: "pen-drag"; anchor: [number, number] }
  | { kind: "pan"; sx: number; sy: number; left: number; top: number };

export function VectorEditor({
  blob,
  width,
  zoom,
  chromeHost,
  scrollerRef,
  exportRef,
  onDirty,
  sink,
}: {
  blob: Blob;
  width: number;
  zoom: number;
  chromeHost: HTMLElement | null;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
  exportRef: React.MutableRefObject<(() => Promise<Blob>) | null>;
  onDirty: () => void;
  sink: UndoSink;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<Element | null>(null);
  const original = useRef<{ width: string | null; height: string | null; style: string | null }>({
    width: null,
    height: null,
    style: null,
  });
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [tool, setTool] = useState<VTool>("select");
  const [selection, setSelection] = useState<Element[]>([]);
  const [direct, setDirect] = useState<{ el: Element; point: number | null } | null>(null);
  const [hover, setHover] = useState<Element | null>(null);
  const [fill, setFill] = useState<string | null>("#3b82f6");
  const [stroke, setStroke] = useState<string | null>("#111827");
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [panelOpen, setPanelOpen] = useState(false);
  const [textEdit, setTextEdit] = useState<{ el: SVGTextElement; value: string } | null>(null);
  const [, setTick] = useState(0);
  const tick = useCallback(() => setTick((n) => n + 1), []);
  const gesture = useRef<Gesture | null>(null);
  const pen = useRef<{ el: SVGPathElement; segs: Seg[]; out: [number, number] | null } | null>(
    null,
  );
  const [cursorPt, setCursorPt] = useState<{ x: number; y: number } | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const history = useRef<{ past: string[]; future: string[]; current: string }>({
    past: [],
    future: [],
    current: "",
  });
  const clipboard = useRef<string[]>([]);

  // Chargement du SVG.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let alive = true;
    blob.text().then((text) => {
      if (!alive) return;
      const doc = new DOMParser().parseFromString(text, "image/svg+xml");
      const src = doc.documentElement;
      if (src.querySelector("parsererror") || src.tagName.toLowerCase() !== "svg") {
        setStatus("error");
        return;
      }
      sanitize(src);
      const root = document.importNode(src, true) as unknown as SVGSVGElement;
      original.current = {
        width: root.getAttribute("width"),
        height: root.getAttribute("height"),
        style: root.getAttribute("style"),
      };
      if (!root.getAttribute("viewBox")) {
        const w = parseFloat(root.getAttribute("width") ?? "") || 800;
        const h = parseFloat(root.getAttribute("height") ?? "") || 600;
        root.setAttribute("viewBox", `0 0 ${w} ${h}`);
      }
      root.removeAttribute("width");
      root.removeAttribute("height");
      root.setAttribute("style", "display:block;width:100%;height:auto;overflow:visible");
      host.replaceChildren(root);
      rootRef.current = root;
      resolveContainer();
      history.current = { past: [], future: [], current: root.innerHTML };
      setStatus("ready");
    });
    return () => {
      alive = false;
    };
  }, [blob]);

  const resolveContainer = () => {
    const root = rootRef.current;
    if (!root) return;
    let c: Element = root;
    for (;;) {
      const kids = Array.from(c.children).filter((k) => !NON_GRAPHIC.has(k.tagName.toLowerCase()));
      const only = kids[0];
      if (
        kids.length === 1 &&
        only &&
        only.tagName.toLowerCase() === "g" &&
        !only.getAttribute("transform")
      )
        c = only;
      else break;
    }
    containerRef.current = c;
  };

  const objects = () =>
    Array.from(containerRef.current?.children ?? []).filter(
      (el) => !NON_GRAPHIC.has(el.tagName.toLowerCase()),
    );

  const topObject = (target: EventTarget | null): Element | null => {
    const container = containerRef.current;
    let el = target instanceof Element ? target : null;
    while (el && el.parentElement !== container && el !== rootRef.current) el = el.parentElement;
    if (!el || el === rootRef.current || NON_GRAPHIC.has(el.tagName.toLowerCase())) return null;
    return el;
  };

  const leafOf = (target: EventTarget | null): Element | null => {
    let el = target instanceof Element ? target : null;
    while (el && !SHAPES.has(el.tagName.toLowerCase()) && el !== rootRef.current)
      el = el.parentElement;
    return el && el !== rootRef.current ? el : null;
  };

  const commit = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const h = history.current;
    const next = root.innerHTML;
    if (next === h.current) return;
    h.past.push(h.current);
    h.current = next;
    h.future = [];
    onDirty();
    sink.record();
    tick();
  }, [onDirty, sink, tick]);

  const restoreSnapshot = (html: string) => {
    const root = rootRef.current;
    if (!root) return;
    root.innerHTML = html;
    resolveContainer();
    setSelection([]);
    setDirect(null);
    pen.current = null;
    tick();
  };

  const finishPen = useCallback(() => {
    const p = pen.current;
    pen.current = null;
    setCursorPt(null);
    if (!p) return;
    if (p.segs.filter((s) => s.c !== "M").length < 1) p.el.remove();
    else {
      setSelection([p.el]);
      commit();
    }
    tick();
  }, [commit, tick]);

  // Raccourcis (le champ invisible de la visionneuse a le focus pendant la modification).
  const keyRef = useRef<(e: React.KeyboardEvent) => void>(() => {});
  keyRef.current = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const sel = selection;
    const nudge = (dx: number, dy: number) => {
      sel.forEach((el) => {
        const d = parentDelta(el, dx, dy);
        el.setAttribute(
          "transform",
          `translate(${round(d.x)} ${round(d.y)}) ${el.getAttribute("transform") ?? ""}`.trim(),
        );
      });
      commit();
    };
    if (e.key === "Escape") {
      e.preventDefault();
      if (pen.current) finishPen();
      else {
        setSelection([]);
        setDirect(null);
      }
      return;
    }
    if (e.key === "Enter" && pen.current) {
      e.preventDefault();
      finishPen();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && sel.length) {
      e.preventDefault();
      sel.forEach((el) => el.remove());
      setSelection([]);
      setDirect(null);
      commit();
      return;
    }
    if (e.key.startsWith("Arrow") && sel.length) {
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 1) * zoom;
      nudge(
        e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0,
        e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0,
      );
      return;
    }
    if (mod) {
      if (k === "a") {
        e.preventDefault();
        setTool("select");
        setSelection(objects());
      } else if (k === "d") {
        e.preventDefault();
        duplicate();
      } else if (k === "g") {
        e.preventDefault();
        if (e.shiftKey) ungroup();
        else group();
      } else if (k === "c" && sel.length) {
        e.preventDefault();
        clipboard.current = sel.map((el) => el.outerHTML);
      } else if (k === "v" && clipboard.current.length) {
        e.preventDefault();
        paste();
      }
      return;
    }
    const t = TOOLS.find((x) => x.key.toLowerCase() === k);
    if (t) {
      e.preventDefault();
      if (pen.current) finishPen();
      setTool(t.id);
    }
  };

  useEffect(() => {
    sink.bind({
      undo: () => {
        const h = history.current;
        const prev = h.past.pop();
        if (prev === undefined) return;
        h.future.push(h.current);
        h.current = prev;
        restoreSnapshot(prev);
      },
      redo: () => {
        const h = history.current;
        const next = h.future.pop();
        if (next === undefined) return;
        h.past.push(h.current);
        h.current = next;
        restoreSnapshot(next);
      },
      key: (e) => keyRef.current(e),
    });
    sink.focus();
    exportRef.current = async () => {
      const root = rootRef.current;
      if (!root) throw new Error("SVG absent");
      const clone = root.cloneNode(true) as SVGSVGElement;
      clone.removeAttribute("style");
      const o = original.current;
      if (o.width) clone.setAttribute("width", o.width);
      if (o.height) clone.setAttribute("height", o.height);
      if (o.style) clone.setAttribute("style", o.style);
      if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", NS);
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
      return new Blob([xml], { type: "image/svg+xml" });
    };
    return () => {
      sink.bind(null);
      exportRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sink, exportRef]);

  // Les poignées suivent le défilement, le zoom et la taille de la fenêtre.
  useEffect(() => {
    const onMove = () => tick();
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [tick]);
  useLayoutEffect(() => {
    tick();
  }, [zoom, width, tick]);

  // Changer d'outil termine le tracé à la plume en cours.
  useEffect(() => {
    if (tool !== "pen" && pen.current) finishPen();
    if (tool !== "direct") setDirect(null);
  }, [tool, finishPen]);

  /* ---------- Actions ---------- */

  const applyStyle = (
    prop: "fill" | "stroke" | "stroke-width" | "opacity",
    value: string | null,
  ) => {
    const targets = prop === "opacity" ? selection : leaves(selection);
    targets.forEach((el) => {
      (el as SVGElement).style?.removeProperty(prop);
      el.setAttribute(prop, value ?? "none");
    });
    if (targets.length) commit();
  };

  const duplicate = () => {
    if (!selection.length) return;
    const copies = selection.map((el) => {
      const c = el.cloneNode(true) as Element;
      c.removeAttribute("id");
      const d = parentDelta(el, 12 * zoom, 12 * zoom);
      c.setAttribute(
        "transform",
        `translate(${round(d.x)} ${round(d.y)}) ${el.getAttribute("transform") ?? ""}`.trim(),
      );
      el.parentNode!.insertBefore(c, el.nextSibling);
      return c;
    });
    setSelection(copies);
    commit();
  };

  const paste = () => {
    const container = containerRef.current;
    if (!container) return;
    const added = clipboard.current.map((html) => {
      const tmp = document.createElementNS(NS, "g");
      tmp.innerHTML = html;
      const el = tmp.firstElementChild!;
      el.removeAttribute("id");
      el.setAttribute("transform", `translate(14 14) ${el.getAttribute("transform") ?? ""}`.trim());
      container.appendChild(el);
      return el;
    });
    clipboard.current = added.map((el) => el.outerHTML);
    setSelection(added);
    commit();
  };

  const group = () => {
    if (selection.length < 2) return;
    const container = containerRef.current!;
    const g = document.createElementNS(NS, "g");
    const ordered = objects().filter((o) => selection.includes(o));
    container.insertBefore(g, ordered[ordered.length - 1]!.nextSibling);
    ordered.forEach((el) => g.appendChild(el));
    setSelection([g]);
    commit();
  };

  const ungroup = () => {
    const groups = selection.filter((el) => el.tagName.toLowerCase() === "g");
    if (!groups.length) return;
    const freed: Element[] = [];
    groups.forEach((g) => {
      const t = g.getAttribute("transform") ?? "";
      Array.from(g.children).forEach((child) => {
        if (t)
          child.setAttribute("transform", `${t} ${child.getAttribute("transform") ?? ""}`.trim());
        g.parentNode!.insertBefore(child, g);
        freed.push(child);
      });
      g.remove();
    });
    setSelection(freed);
    commit();
  };

  const arrange = (to: "front" | "back" | "forward" | "backward") => {
    const container = containerRef.current;
    if (!container || !selection.length) return;
    const ordered = objects().filter((o) => selection.includes(o));
    if (to === "front") ordered.forEach((el) => container.appendChild(el));
    if (to === "back") {
      const first = objects().find((o) => !selection.includes(o));
      ordered.forEach((el) => container.insertBefore(el, first ?? null));
    }
    if (to === "forward")
      [...ordered].reverse().forEach((el) => {
        const next = el.nextElementSibling;
        if (next) container.insertBefore(next, el);
      });
    if (to === "backward")
      ordered.forEach((el) => {
        const prev = el.previousElementSibling;
        if (prev && !NON_GRAPHIC.has(prev.tagName.toLowerCase())) container.insertBefore(el, prev);
      });
    commit();
  };

  const align = (to: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") => {
    if (selection.length < 2) return;
    const box = union(selection.map(rectOf))!;
    selection.forEach((el) => {
      const b = rectOf(el);
      const dx =
        to === "left"
          ? box.x - b.x
          : to === "right"
            ? box.x + box.w - (b.x + b.w)
            : to === "hcenter"
              ? box.x + box.w / 2 - (b.x + b.w / 2)
              : 0;
      const dy =
        to === "top"
          ? box.y - b.y
          : to === "bottom"
            ? box.y + box.h - (b.y + b.h)
            : to === "vcenter"
              ? box.y + box.h / 2 - (b.y + b.h / 2)
              : 0;
      const d = parentDelta(el, dx, dy);
      el.setAttribute(
        "transform",
        `translate(${round(d.x)} ${round(d.y)}) ${el.getAttribute("transform") ?? ""}`.trim(),
      );
    });
    commit();
  };

  /** Position et taille dans les unités du document. */
  const geometry = () => {
    const root = rootRef.current;
    const box = union(selection.map(rectOf));
    if (!root || !box) return null;
    const a = toLocal(root, box.x, box.y);
    const b = toLocal(root, box.x + box.w, box.y + box.h);
    return { x: round(a.x), y: round(a.y), w: round(b.x - a.x), h: round(b.y - a.y), box };
  };

  const setGeometry = (field: "x" | "y" | "w" | "h", value: number) => {
    const g = geometry();
    const root = rootRef.current;
    if (!g || !root || Number.isNaN(value)) return;
    const s = toScreen(root, 1, 0).x - toScreen(root, 0, 0).x;
    if (field === "x" || field === "y") {
      const dx = field === "x" ? (value - g.x) * s : 0;
      const dy = field === "y" ? (value - g.y) * s : 0;
      selection.forEach((el) => {
        const d = parentDelta(el, dx, dy);
        el.setAttribute(
          "transform",
          `translate(${round(d.x)} ${round(d.y)}) ${el.getAttribute("transform") ?? ""}`.trim(),
        );
      });
    } else {
      if (value <= 0) return;
      const sx = field === "w" ? value / (g.w || 1) : 1;
      const sy = field === "h" ? value / (g.h || 1) : 1;
      selection.forEach((el) => {
        const a = toLocal(el.parentNode as Element, g.box.x, g.box.y);
        el.setAttribute(
          "transform",
          `translate(${round(a.x)} ${round(a.y)}) scale(${round(sx * 1000) / 1000} ${round(sy * 1000) / 1000}) translate(${round(-a.x)} ${round(-a.y)}) ${el.getAttribute("transform") ?? ""}`.trim(),
        );
      });
    }
    commit();
  };

  /* ---------- Pointeur sur la planche ---------- */

  const containerLocal = (x: number, y: number) =>
    toLocal(containerRef.current ?? rootRef.current!, x, y);

  const onPointerDown = (e: React.PointerEvent) => {
    const root = rootRef.current;
    const container = containerRef.current;
    if (!root || !container || e.button > 0 || textEdit) return;
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      /* pointeur relâché */
    }
    const { clientX: x, clientY: y } = e;

    if (tool === "hand") {
      const sc = scrollerRef.current;
      if (sc)
        gesture.current = { kind: "pan", sx: x, sy: y, left: sc.scrollLeft, top: sc.scrollTop };
      return;
    }

    if (tool === "select") {
      const obj = topObject(e.target);
      if (!obj) {
        if (!e.shiftKey) setSelection([]);
        gesture.current = { kind: "marquee", sx: x, sy: y, x, y, add: e.shiftKey };
        return;
      }
      let sel = selection;
      if (e.shiftKey) sel = sel.includes(obj) ? sel.filter((s) => s !== obj) : [...sel, obj];
      else if (!sel.includes(obj)) sel = [obj];
      if (e.altKey && sel.length) {
        // Alt + glisser : déplace une copie.
        sel = sel.map((el) => {
          const c = el.cloneNode(true) as Element;
          c.removeAttribute("id");
          el.parentNode!.insertBefore(c, el.nextSibling);
          return c;
        });
      }
      setSelection(sel);
      gesture.current = {
        kind: "move",
        els: sel,
        orig: sel.map((el) => el.getAttribute("transform") ?? ""),
        sx: x,
        sy: y,
        moved: false,
      };
      return;
    }

    if (tool === "direct") {
      const leaf = leafOf(e.target);
      if (!leaf) {
        setDirect(null);
        setSelection([]);
        return;
      }
      setDirect({ el: leaf, point: null });
      setSelection([leaf]);
      gesture.current = {
        kind: "move",
        els: [leaf],
        orig: [leaf.getAttribute("transform") ?? ""],
        sx: x,
        sy: y,
        moved: false,
      };
      return;
    }

    if (tool === "pipette") {
      const leaf = leafOf(e.target);
      if (!leaf) return;
      const cs = getComputedStyle(leaf);
      const f = hexOf(cs.fill);
      const s = hexOf(cs.stroke);
      const w = parseFloat(cs.strokeWidth) || 0;
      setFill(f);
      setStroke(s);
      setStrokeWidth(w);
      if (selection.length) {
        leaves(selection).forEach((el) => {
          (el as SVGElement).style?.removeProperty("fill");
          (el as SVGElement).style?.removeProperty("stroke");
          el.setAttribute("fill", f ?? "none");
          el.setAttribute("stroke", s ?? "none");
          el.setAttribute("stroke-width", String(w));
        });
        commit();
      }
      return;
    }

    const p = containerLocal(x, y);
    const style = (el: Element, withFill = true) => {
      el.setAttribute("fill", withFill ? (fill ?? "none") : "none");
      el.setAttribute("stroke", stroke ?? "none");
      el.setAttribute("stroke-width", String(strokeWidth));
      el.setAttribute("stroke-linecap", "round");
      el.setAttribute("stroke-linejoin", "round");
    };

    if (tool === "pen") {
      const cur = pen.current;
      if (cur) {
        const first = cur.segs[0]!;
        const firstScreen = toScreen(container, first.v[0] as number, first.v[1] as number);
        const prevEnd = endOf(cur.segs[cur.segs.length - 1]!)!;
        if (cur.segs.length > 2 && Math.hypot(firstScreen.x - x, firstScreen.y - y) < 10) {
          const c1 = cur.out ?? prevEnd;
          cur.segs.push({
            c: "C",
            v: [
              c1[0],
              c1[1],
              first.v[0] as number,
              first.v[1] as number,
              first.v[0] as number,
              first.v[1] as number,
            ],
          });
          cur.segs.push({ c: "Z", v: [] });
          cur.el.setAttribute("d", serializePath(cur.segs));
          cur.el.setAttribute("fill", fill ?? "none");
          finishPen();
          return;
        }
        const c1 = cur.out ?? prevEnd;
        cur.segs.push({ c: "C", v: [c1[0], c1[1], p.x, p.y, p.x, p.y] });
        cur.out = null;
        cur.el.setAttribute("d", serializePath(cur.segs));
      } else {
        const el = document.createElementNS(NS, "path");
        style(el, false);
        const segs: Seg[] = [{ c: "M", v: [p.x, p.y] }];
        el.setAttribute("d", serializePath(segs));
        container.appendChild(el);
        pen.current = { el, segs, out: null };
      }
      gesture.current = { kind: "pen-drag", anchor: [p.x, p.y] };
      tick();
      return;
    }

    if (tool === "pencil") {
      const el = document.createElementNS(NS, "path");
      style(el, false);
      el.setAttribute("d", `M${round(p.x)} ${round(p.y)}`);
      container.appendChild(el);
      gesture.current = { kind: "pencil", el, pts: [[p.x, p.y]] };
      return;
    }

    if (tool === "text") {
      const el = document.createElementNS(NS, "text");
      el.setAttribute("x", String(round(p.x)));
      el.setAttribute("y", String(round(p.y)));
      const s = toLocal(container, 0, 0);
      const s2 = toLocal(container, 0, 24);
      el.setAttribute("font-size", String(round(Math.abs(s2.y - s.y)) || 24));
      el.setAttribute("font-family", "Inter, Arial, sans-serif");
      el.setAttribute("fill", fill ?? stroke ?? "#111827");
      container.appendChild(el);
      setTextEdit({ el, value: "" });
      return;
    }

    // Formes : rectangle, ellipse, segment, étoile.
    const tag = { rect: "rect", ellipse: "ellipse", line: "line", star: "polygon" }[tool as "rect"];
    const el = document.createElementNS(NS, tag);
    style(el, tool !== "line");
    container.appendChild(el);
    gesture.current = { kind: "draw", el, sx: p.x, sy: p.y, tool };
    updateShape(el, tool, p.x, p.y, p.x, p.y, false);
  };

  const updateShape = (
    el: Element,
    t: VTool,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    shift: boolean,
  ) => {
    let dx = x1 - x0;
    let dy = y1 - y0;
    if (shift && t !== "line") {
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * m;
      dy = Math.sign(dy || 1) * m;
    }
    if (shift && t === "line") {
      const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      dx = len * Math.cos(a);
      dy = len * Math.sin(a);
    }
    const set = (a: string, v: number) => el.setAttribute(a, String(round(v)));
    if (t === "rect") {
      set("x", Math.min(x0, x0 + dx));
      set("y", Math.min(y0, y0 + dy));
      set("width", Math.abs(dx));
      set("height", Math.abs(dy));
    } else if (t === "ellipse") {
      set("cx", x0 + dx / 2);
      set("cy", y0 + dy / 2);
      set("rx", Math.abs(dx) / 2);
      set("ry", Math.abs(dy) / 2);
    } else if (t === "line") {
      set("x1", x0);
      set("y1", y0);
      set("x2", x0 + dx);
      set("y2", y0 + dy);
    } else if (t === "star") {
      el.setAttribute("points", starPoints(x0, y0, Math.hypot(dx, dy)));
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    const { clientX: x, clientY: y } = e;
    if (!g) {
      if (tool === "pen" && pen.current) setCursorPt({ x, y });
      if (tool === "select" || tool === "direct") {
        const h = tool === "select" ? topObject(e.target) : leafOf(e.target);
        if (h !== hover) setHover(h);
      }
      return;
    }
    if (g.kind === "pan") {
      const sc = scrollerRef.current;
      if (sc) {
        sc.scrollLeft = g.left - (x - g.sx);
        sc.scrollTop = g.top - (y - g.sy);
      }
      return;
    }
    if (g.kind === "move") {
      let dx = x - g.sx;
      let dy = y - g.sy;
      if (!g.moved && Math.hypot(dx, dy) < 3) return;
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      g.moved = true;
      g.els.forEach((el, i) => {
        const d = parentDelta(el, dx, dy);
        el.setAttribute("transform", `translate(${round(d.x)} ${round(d.y)}) ${g.orig[i]}`.trim());
      });
      tick();
      return;
    }
    if (g.kind === "scale") {
      const { box, hx, hy } = g;
      const ax = hx > 0 ? box.x : hx < 0 ? box.x + box.w : box.x + box.w / 2;
      const ay = hy > 0 ? box.y : hy < 0 ? box.y + box.h : box.y + box.h / 2;
      let sx = hx ? (x - ax) / (hx > 0 ? box.w : -box.w) : 1;
      let sy = hy ? (y - ay) / (hy > 0 ? box.h : -box.h) : 1;
      if (e.shiftKey && hx && hy) {
        const s = Math.max(Math.abs(sx), Math.abs(sy));
        sx = Math.sign(sx || 1) * s;
        sy = Math.sign(sy || 1) * s;
      }
      if (!Number.isFinite(sx) || Math.abs(sx) < 0.01) sx = 0.01;
      if (!Number.isFinite(sy) || Math.abs(sy) < 0.01) sy = 0.01;
      g.els.forEach((el, i) => {
        const a = toLocal(el.parentNode as Element, ax, ay);
        el.setAttribute(
          "transform",
          `translate(${round(a.x)} ${round(a.y)}) scale(${round(sx * 1000) / 1000} ${round(sy * 1000) / 1000}) translate(${round(-a.x)} ${round(-a.y)}) ${g.orig[i]}`.trim(),
        );
      });
      tick();
      return;
    }
    if (g.kind === "rotate") {
      let deg = ((Math.atan2(y - g.cy, x - g.cx) - g.a0) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      g.els.forEach((el, i) => {
        const c = toLocal(el.parentNode as Element, g.cx, g.cy);
        el.setAttribute(
          "transform",
          `rotate(${round(deg)} ${round(c.x)} ${round(c.y)}) ${g.orig[i]}`.trim(),
        );
      });
      tick();
      return;
    }
    if (g.kind === "marquee") {
      g.x = x;
      g.y = y;
      setMarquee({
        x: Math.min(g.sx, x),
        y: Math.min(g.sy, y),
        w: Math.abs(x - g.sx),
        h: Math.abs(y - g.sy),
      });
      return;
    }
    if (g.kind === "point") {
      const p = toLocal(g.el, x, y);
      movePoint(g.el, g.index, p.x, p.y, g.original);
      tick();
      return;
    }
    if (g.kind === "draw") {
      const p = containerLocal(x, y);
      updateShape(g.el, g.tool, g.sx, g.sy, p.x, p.y, e.shiftKey);
      tick();
      return;
    }
    if (g.kind === "pencil") {
      const p = containerLocal(x, y);
      const last = g.pts[g.pts.length - 1]!;
      const s1 = toScreen(containerRef.current!, last[0], last[1]);
      if (Math.hypot(s1.x - x, s1.y - y) < 2.5) return;
      g.pts.push([p.x, p.y]);
      let d = `M${round(g.pts[0]![0])} ${round(g.pts[0]![1])}`;
      for (let i = 1; i < g.pts.length - 1; i++) {
        const [ax, ay] = g.pts[i]!;
        const [bx, by] = g.pts[i + 1]!;
        d += ` Q${round(ax)} ${round(ay)} ${round((ax + bx) / 2)} ${round((ay + by) / 2)}`;
      }
      const end = g.pts[g.pts.length - 1]!;
      d += ` L${round(end[0])} ${round(end[1])}`;
      g.el.setAttribute("d", d);
      return;
    }
    if (g.kind === "pen-drag") {
      const cur = pen.current;
      if (!cur) return;
      const p = containerLocal(x, y);
      const [ax, ay] = g.anchor;
      if (Math.hypot(p.x - ax, p.y - ay) < 0.5) return;
      cur.out = [p.x, p.y];
      const last = cur.segs[cur.segs.length - 1]!;
      if (last.c === "C") {
        last.v[2] = 2 * ax - p.x;
        last.v[3] = 2 * ay - p.y;
      }
      cur.el.setAttribute("d", serializePath(cur.segs));
      tick();
    }
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === "move") {
      if (g.moved) commit();
      else tick();
    } else if (g.kind === "scale" || g.kind === "rotate" || g.kind === "point") {
      commit();
    } else if (g.kind === "marquee") {
      setMarquee(null);
      const box = {
        x: Math.min(g.sx, g.x),
        y: Math.min(g.sy, g.y),
        w: Math.abs(g.x - g.sx),
        h: Math.abs(g.y - g.sy),
      };
      if (box.w < 3 && box.h < 3) return;
      const hit = objects().filter((el) => {
        const b = rectOf(el);
        return b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y;
      });
      setSelection(g.add ? Array.from(new Set([...selection, ...hit])) : hit);
    } else if (g.kind === "draw") {
      const b = rectOf(g.el);
      if (b.w < 3 && b.h < 3) g.el.remove();
      else {
        setSelection([g.el]);
        commit();
      }
    } else if (g.kind === "pencil") {
      if (g.pts.length < 2) g.el.remove();
      else {
        setSelection([g.el]);
        commit();
      }
    }
    sink.focus();
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tool !== "select" && tool !== "direct") return;
    const leaf = leafOf(e.target);
    if (leaf?.tagName.toLowerCase() === "text")
      setTextEdit({ el: leaf as SVGTextElement, value: leaf.textContent ?? "" });
    else if (tool === "select" && leaf) {
      setTool("direct");
      setDirect({ el: leaf, point: null });
      setSelection([leaf]);
    }
  };

  const commitText = () => {
    const t = textEdit;
    setTextEdit(null);
    if (!t) return;
    if (!t.value.trim()) t.el.remove();
    else {
      t.el.textContent = t.value;
      setSelection([t.el]);
    }
    commit();
    sink.focus();
  };

  /* ---------- Poignées (dans un calque à l'échelle de l'écran) ---------- */

  const startScale = (e: React.PointerEvent, hx: number, hy: number) => {
    e.stopPropagation();
    const box = union(selection.map(rectOf));
    if (!box) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    gesture.current = {
      kind: "scale",
      els: selection,
      orig: selection.map((el) => el.getAttribute("transform") ?? ""),
      box,
      hx,
      hy,
    };
  };

  const startRotate = (e: React.PointerEvent) => {
    e.stopPropagation();
    const box = union(selection.map(rectOf));
    if (!box) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    gesture.current = {
      kind: "rotate",
      els: selection,
      orig: selection.map((el) => el.getAttribute("transform") ?? ""),
      cx,
      cy,
      a0: Math.atan2(e.clientY - cy, e.clientX - cx),
    };
  };

  const startPoint = (e: React.PointerEvent, index: number) => {
    e.stopPropagation();
    if (!direct) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDirect({ el: direct.el, point: index });
    gesture.current = {
      kind: "point",
      el: direct.el,
      index,
      original: direct.el.getAttribute("d") ?? "",
    };
  };

  const ready = status === "ready" && rootRef.current?.isConnected;
  const selBox =
    ready && tool === "select" ? union(selection.filter((el) => el.isConnected).map(rectOf)) : null;
  const hoverBox =
    ready && hover && hover.isConnected && !selection.includes(hover) ? rectOf(hover) : null;
  const directPts =
    ready && direct && direct.el.isConnected
      ? editPoints(direct.el).map((p) => ({ ...p, s: toScreen(direct.el, p.x, p.y) }))
      : [];

  const overlay = (
    <svg
      className="pointer-events-none fixed inset-0 z-[5] h-full w-full overflow-visible"
      aria-hidden
    >
      {hoverBox && (
        <rect
          x={hoverBox.x}
          y={hoverBox.y}
          width={hoverBox.w}
          height={hoverBox.h}
          fill="none"
          stroke="#3b82f6"
          strokeWidth={1}
          strokeOpacity={0.6}
        />
      )}
      {tool === "select" &&
        selection.length > 1 &&
        selection
          .filter((el) => el.isConnected)
          .map((el, i) => {
            const b = rectOf(el);
            return (
              <rect
                key={i}
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                fill="none"
                stroke="#3b82f6"
                strokeWidth={1}
                strokeOpacity={0.5}
              />
            );
          })}
      {selBox && (
        <g>
          <rect
            x={selBox.x}
            y={selBox.y}
            width={selBox.w}
            height={selBox.h}
            fill="none"
            stroke="#3b82f6"
            strokeWidth={1.2}
          />
          <line
            x1={selBox.x + selBox.w / 2}
            y1={selBox.y}
            x2={selBox.x + selBox.w / 2}
            y2={selBox.y - 22}
            stroke="#3b82f6"
            strokeWidth={1.2}
          />
          <circle
            cx={selBox.x + selBox.w / 2}
            cy={selBox.y - 26}
            r={6}
            fill="#fff"
            stroke="#3b82f6"
            strokeWidth={1.5}
            className="pointer-events-auto cursor-grab touch-none"
            onPointerDown={startRotate}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          >
            <title>Faire pivoter (Maj : par 15°)</title>
          </circle>
          {[-1, 0, 1].flatMap((hy) =>
            [-1, 0, 1].map((hx) => {
              if (!hx && !hy) return null;
              const cx = selBox.x + ((hx + 1) / 2) * selBox.w;
              const cy = selBox.y + ((hy + 1) / 2) * selBox.h;
              const cursor =
                hx && hy
                  ? hx === hy
                    ? "nwse-resize"
                    : "nesw-resize"
                  : hx
                    ? "ew-resize"
                    : "ns-resize";
              return (
                <rect
                  key={`${hx}${hy}`}
                  x={cx - 5}
                  y={cy - 5}
                  width={10}
                  height={10}
                  fill="#fff"
                  stroke="#3b82f6"
                  strokeWidth={1.5}
                  className="pointer-events-auto touch-none"
                  style={{ cursor }}
                  onPointerDown={(e) => startScale(e, hx, hy)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                />
              );
            }),
          )}
        </g>
      )}
      {tool === "direct" && direct && direct.el.isConnected && (
        <g>
          {(() => {
            const b = rectOf(direct.el);
            return (
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                fill="none"
                stroke="#3b82f6"
                strokeWidth={1}
                strokeDasharray="4 3"
              />
            );
          })()}
          {directPts.map((p, i) => {
            if (p.kind !== "ctrl") return null;
            const owner = directPts.find((q) => q.kind === "anchor" && q.owner === p.owner);
            return owner ? (
              <line
                key={`l${i}`}
                x1={owner.s.x}
                y1={owner.s.y}
                x2={p.s.x}
                y2={p.s.y}
                stroke="#3b82f6"
                strokeWidth={1}
              />
            ) : null;
          })}
          {directPts.map((p, i) =>
            p.kind === "anchor" ? (
              <rect
                key={i}
                x={p.s.x - 4.5}
                y={p.s.y - 4.5}
                width={9}
                height={9}
                fill={direct.point === i ? "#3b82f6" : "#fff"}
                stroke="#3b82f6"
                strokeWidth={1.5}
                className="pointer-events-auto cursor-move touch-none"
                onPointerDown={(e) => startPoint(e, i)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
              />
            ) : (
              <circle
                key={i}
                cx={p.s.x}
                cy={p.s.y}
                r={4}
                fill={direct.point === i ? "#3b82f6" : "#fff"}
                stroke="#3b82f6"
                strokeWidth={1.5}
                className="pointer-events-auto cursor-move touch-none"
                onPointerDown={(e) => startPoint(e, i)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
              />
            ),
          )}
        </g>
      )}
      {tool === "pen" && pen.current && containerRef.current && (
        <g>
          {pen.current.segs.map((s, i) => {
            const end = endOf(s);
            if (!end) return null;
            const sp = toScreen(containerRef.current!, end[0], end[1]);
            return (
              <rect
                key={i}
                x={sp.x - 4}
                y={sp.y - 4}
                width={8}
                height={8}
                fill={i === 0 ? "#3b82f6" : "#fff"}
                stroke="#3b82f6"
                strokeWidth={1.5}
              />
            );
          })}
          {cursorPt &&
            (() => {
              const end = endOf(pen.current!.segs[pen.current!.segs.length - 1]!)!;
              const sp = toScreen(containerRef.current!, end[0], end[1]);
              return (
                <line
                  x1={sp.x}
                  y1={sp.y}
                  x2={cursorPt.x}
                  y2={cursorPt.y}
                  stroke="#3b82f6"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                />
              );
            })()}
        </g>
      )}
      {marquee && (
        <rect
          x={marquee.x}
          y={marquee.y}
          width={marquee.w}
          height={marquee.h}
          fill="#3b82f6"
          fillOpacity={0.08}
          stroke="#3b82f6"
          strokeWidth={1}
          strokeDasharray="4 3"
        />
      )}
    </svg>
  );

  const textBox = textEdit && textEdit.el.isConnected ? textEdit.el.getBoundingClientRect() : null;
  const textScreen = textEdit
    ? toScreen(
        textEdit.el,
        Number(textEdit.el.getAttribute("x")),
        Number(textEdit.el.getAttribute("y")),
      )
    : null;

  const sel = selection.filter((el) => el.isConnected);
  const firstLeaf = leaves(sel)[0];
  const cs = firstLeaf ? getComputedStyle(firstLeaf) : null;
  const curFill = cs ? hexOf(cs.fill) : fill;
  const curStroke = cs ? hexOf(cs.stroke) : stroke;
  const curWidth = cs ? parseFloat(cs.strokeWidth) || 0 : strokeWidth;
  const curOpacity = sel[0] ? Number(getComputedStyle(sel[0]).opacity) : 1;
  const geo = sel.length ? geometry() : null;

  const field = (label: string, value: number, key: "x" | "y" | "w" | "h") => (
    <label className="flex items-center gap-1.5 rounded-md border border-border bg-background px-2 text-xs">
      <span className="w-3 text-muted-foreground">{label}</span>
      <input
        key={`${key}-${value}`}
        type="number"
        defaultValue={value}
        onBlur={(e) => setGeometry(key, Number(e.target.value))}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className="h-8 w-full min-w-0 bg-transparent tabular-nums outline-none"
      />
    </label>
  );

  const panel = (
    <div className="space-y-4">
      <section className="space-y-2">
        <p className="text-[11px] font-medium text-muted-foreground">Fond</p>
        <ColorGrid
          value={curFill}
          allowNone
          onPick={(c) => {
            setFill(c);
            applyStyle("fill", c);
          }}
        />
      </section>
      <section className="space-y-2">
        <p className="text-[11px] font-medium text-muted-foreground">Contour</p>
        <ColorGrid
          value={curStroke}
          allowNone
          onPick={(c) => {
            setStroke(c);
            applyStyle("stroke", c);
          }}
        />
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={24}
            step={0.5}
            value={curWidth}
            aria-label="Épaisseur du contour"
            onChange={(e) => {
              const v = Number(e.target.value);
              setStrokeWidth(v);
              leaves(sel).forEach((el) => el.setAttribute("stroke-width", String(v)));
              tick();
            }}
            onPointerUp={() => sel.length && commit()}
            className="flex-1 accent-[var(--primary)]"
          />
          <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
            {curWidth} px
          </span>
        </div>
      </section>
      {sel.length > 0 && (
        <>
          <section className="space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">Opacité</p>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={curOpacity}
                aria-label="Opacité"
                onChange={(e) => {
                  sel.forEach((el) => el.setAttribute("opacity", e.target.value));
                  tick();
                }}
                onPointerUp={() => commit()}
                className="flex-1 accent-[var(--primary)]"
              />
              <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
                {Math.round(curOpacity * 100)} %
              </span>
            </div>
          </section>
          {geo && (
            <section className="space-y-2">
              <p className="text-[11px] font-medium text-muted-foreground">Position et taille</p>
              <div className="grid grid-cols-2 gap-1.5">
                {field("X", geo.x, "x")}
                {field("Y", geo.y, "y")}
                {field("L", geo.w, "w")}
                {field("H", geo.h, "h")}
              </div>
            </section>
          )}
          {sel.length > 1 && (
            <section className="space-y-2">
              <p className="text-[11px] font-medium text-muted-foreground">Aligner</p>
              <div className="flex flex-wrap gap-0.5">
                {(["left", "hcenter", "right", "top", "vcenter", "bottom"] as const).map((a) => (
                  <ToolButton
                    key={a}
                    size="sm"
                    label={
                      {
                        left: "Aligner à gauche",
                        hcenter: "Centrer horizontalement",
                        right: "Aligner à droite",
                        top: "Aligner en haut",
                        vcenter: "Centrer verticalement",
                        bottom: "Aligner en bas",
                      }[a]
                    }
                    onClick={() => align(a)}
                  >
                    <AlignObjIcon className="size-4" to={a} />
                  </ToolButton>
                ))}
              </div>
            </section>
          )}
          <section className="space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">Disposition</p>
            <div className="flex flex-wrap gap-0.5">
              <ToolButton size="sm" label="Premier plan" onClick={() => arrange("front")}>
                <FrontIcon className="size-4" />
              </ToolButton>
              <ToolButton size="sm" label="Arrière-plan" onClick={() => arrange("back")}>
                <BackIcon className="size-4" />
              </ToolButton>
              <ToolButton size="sm" label="Dupliquer (Ctrl D)" onClick={duplicate}>
                <DuplicateIcon className="size-4" />
              </ToolButton>
              <ToolButton
                size="sm"
                label="Grouper (Ctrl G)"
                onClick={group}
                disabled={sel.length < 2}
              >
                <GroupIcon className="size-4" />
              </ToolButton>
              <ToolButton
                size="sm"
                label="Dissocier (Ctrl Maj G)"
                onClick={ungroup}
                disabled={!sel.some((el) => el.tagName.toLowerCase() === "g")}
              >
                <UngroupIcon className="size-4" />
              </ToolButton>
              <ToolButton
                size="sm"
                label="Supprimer (Suppr)"
                onClick={() => {
                  sel.forEach((el) => el.remove());
                  setSelection([]);
                  setDirect(null);
                  commit();
                }}
              >
                <Trash2 className="size-4" />
              </ToolButton>
            </div>
          </section>
        </>
      )}
      {!sel.length && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Les couleurs choisies ici s'appliquent aux prochaines formes. Sélectionnez un objet pour
          le modifier.
        </p>
      )}
    </div>
  );

  const toolbar = (
    <div
      role="toolbar"
      aria-label="Outils vectoriels"
      className={cn(
        "pointer-events-auto flex items-center gap-0.5 rounded-2xl border border-border bg-background/95 p-1.5 shadow-2xl backdrop-blur",
        // Téléphone : les outils passent sur deux lignes au lieu de sortir de l'écran
        // (annuler, rétablir et propriétés restent visibles).
        "max-lg:max-w-[calc(100vw-1rem)] max-lg:flex-wrap max-lg:justify-center lg:flex-col",
      )}
    >
      {TOOLS.map((t) => (
        <ToolButton
          key={t.id}
          label={`${t.label} (${t.key})`}
          active={tool === t.id}
          onClick={() => setTool(t.id)}
        >
          {t.icon({ className: "size-[18px]" })}
        </ToolButton>
      ))}
      <span className="max-lg:hidden">
        <Divider vertical />
      </span>
      <span className="lg:hidden">
        <Divider />
      </span>
      <ToolButton
        label="Annuler (Ctrl Z)"
        onClick={sink.undo}
        disabled={!history.current.past.length}
      >
        <Undo2 className="size-[18px]" />
      </ToolButton>
      <ToolButton
        label="Rétablir (Ctrl Maj Z)"
        onClick={sink.redo}
        disabled={!history.current.future.length}
      >
        <Redo2 className="size-[18px]" />
      </ToolButton>
      <span className="lg:hidden">
        <ToolButton label="Propriétés" active={panelOpen} onClick={() => setPanelOpen((v) => !v)}>
          <SlidersHorizontal className="size-[18px]" />
        </ToolButton>
      </span>
    </div>
  );

  const chrome = chromeHost
    ? createPortal(
        <>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:inset-y-0 lg:left-3 lg:right-auto lg:items-center lg:pb-0">
            {toolbar}
          </div>
          <aside className="pointer-events-auto absolute bottom-3 right-3 top-3 hidden w-64 overflow-y-auto rounded-2xl border border-border bg-background/95 p-4 shadow-2xl backdrop-blur lg:block">
            <p className="mb-3 text-sm font-semibold">
              {sel.length
                ? `${sel.length} objet${sel.length > 1 ? "s" : ""} sélectionné${sel.length > 1 ? "s" : ""}`
                : "Propriétés"}
            </p>
            {panel}
          </aside>
          {panelOpen && (
            <div className="pointer-events-auto absolute inset-x-2 bottom-20 max-h-[50vh] overflow-y-auto rounded-2xl border border-border bg-background p-4 shadow-2xl lg:hidden">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold">Propriétés</p>
                <button
                  type="button"
                  aria-label="Fermer les propriétés"
                  onClick={() => setPanelOpen(false)}
                  className="grid size-8 place-items-center rounded-lg hover:bg-secondary/70"
                >
                  <X className="size-4" />
                </button>
              </div>
              {panel}
            </div>
          )}
          {overlay}
          {textEdit && textScreen && (
            <input
              autoFocus
              value={textEdit.value}
              placeholder="Votre texte"
              onChange={(e) => setTextEdit({ ...textEdit, value: e.target.value })}
              onBlur={commitText}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") {
                  setTextEdit({ ...textEdit, value: textEdit.el.textContent ?? "" });
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="pointer-events-auto fixed z-10 min-w-[10rem] rounded-md border-2 border-dashed border-primary bg-background/95 px-1.5 py-0.5 text-base font-medium shadow-lg outline-none"
              style={{ left: textScreen.x - 4, top: (textBox?.top ?? textScreen.y - 24) - 4 }}
            />
          )}
        </>,
        chromeHost,
      )
    : null;

  const cursor =
    tool === "hand"
      ? "grab"
      : tool === "select" || tool === "direct"
        ? "default"
        : tool === "text"
          ? "text"
          : tool === "pipette"
            ? "copy"
            : "crosshair";

  return (
    <div className="relative" style={{ width }}>
      {status === "loading" && (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Ouverture du dessin…
        </div>
      )}
      {status === "error" && (
        <p className="py-20 text-center text-sm text-muted-foreground">
          Ce fichier SVG n'a pas pu être lu.
        </p>
      )}
      <div
        ref={hostRef}
        className="touch-none select-none rounded-sm bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_12px_32px_-12px_rgba(15,23,42,0.3)] ring-1 ring-black/5"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={onDoubleClick}
      />
      {chrome}
    </div>
  );
}
