// frontend/components/file-viewer/annotations.tsx
// Calque d'annotation posé sur l'aperçu : stylo, surligneur, flèche, rectangle, ellipse,
// texte, gomme et déplacement. Les tracés sont vectoriels, en coordonnées de la page.

"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { getStroke } from "perfect-freehand";
import { cn } from "@/lib/core/utils";

export type Tool = "move" | "pen" | "marker" | "arrow" | "rect" | "ellipse" | "text" | "eraser";

type Base = { id: string; color: string; size: number };
type StrokeShape = Base & { type: "pen" | "marker"; points: [number, number, number][] };
type BoxShape = Base & {
  type: "arrow" | "rect" | "ellipse";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};
type TextShape = Base & { type: "text"; x: number; y: number; text: string };
export type Shape = StrokeShape | BoxShape | TextShape;

const isBox = (s: Shape): s is BoxShape =>
  s.type === "arrow" || s.type === "rect" || s.type === "ellipse";

export const COLORS = [
  { value: "#111827", label: "Noir" },
  { value: "#ef4444", label: "Rouge" },
  { value: "#f97316", label: "Orange" },
  { value: "#facc15", label: "Jaune" },
  { value: "#22c55e", label: "Vert" },
  { value: "#3b82f6", label: "Bleu" },
  { value: "#a855f7", label: "Violet" },
  { value: "#ffffff", label: "Blanc" },
];

export const SIZES = [
  { value: 2, label: "Fin" },
  { value: 4, label: "Moyen" },
  { value: 8, label: "Épais" },
];

const uid = () => Math.random().toString(36).slice(2, 10);
const textSize = (size: number) => 12 + size * 2.5;

function strokePath(points: [number, number, number][], size: number, marker: boolean) {
  const outline = getStroke(points, {
    size: marker ? size * 4 + 8 : size * 2 + 2,
    thinning: marker ? 0 : 0.55,
    smoothing: 0.6,
    streamline: 0.45,
    simulatePressure: !marker && points.every((p) => p[2] === 0.5),
    last: true,
  });
  if (!outline.length) return "";
  const d = outline.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length]!;
      acc.push(x0!, y0!, (x0! + x1!) / 2, (y0! + y1!) / 2);
      return acc;
    },
    ["M", ...outline[0]!, "Q"] as (string | number)[],
  );
  return `${d.join(" ")} Z`;
}

function ShapeView({ shape, selected }: { shape: Shape; selected?: boolean }) {
  const common = { "data-shape-id": shape.id } as const;
  let node: React.ReactNode;
  switch (shape.type) {
    case "pen":
    case "marker":
      node = (
        <path
          {...common}
          d={strokePath(shape.points, shape.size, shape.type === "marker")}
          fill={shape.color}
          opacity={shape.type === "marker" ? 0.38 : 1}
          style={shape.type === "marker" ? { mixBlendMode: "multiply" } : undefined}
        />
      );
      break;
    case "rect":
      node = (
        <rect
          {...common}
          x={Math.min(shape.x1, shape.x2)}
          y={Math.min(shape.y1, shape.y2)}
          width={Math.abs(shape.x2 - shape.x1)}
          height={Math.abs(shape.y2 - shape.y1)}
          rx={4}
          fill="none"
          stroke={shape.color}
          strokeWidth={shape.size}
        />
      );
      break;
    case "ellipse":
      node = (
        <ellipse
          {...common}
          cx={(shape.x1 + shape.x2) / 2}
          cy={(shape.y1 + shape.y2) / 2}
          rx={Math.abs(shape.x2 - shape.x1) / 2}
          ry={Math.abs(shape.y2 - shape.y1) / 2}
          fill="none"
          stroke={shape.color}
          strokeWidth={shape.size}
        />
      );
      break;
    case "arrow": {
      const { x1, y1, x2, y2, size } = shape;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = 10 + size * 2.5;
      const p = (a: number) =>
        `${x2 - head * Math.cos(angle + a)},${y2 - head * Math.sin(angle + a)}`;
      node = (
        <g
          {...common}
          stroke={shape.color}
          strokeWidth={size}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
          <polyline points={`${p(0.45)} ${x2},${y2} ${p(-0.45)}`} />
        </g>
      );
      break;
    }
    case "text": {
      const fs = textSize(shape.size);
      node = (
        <text
          {...common}
          x={shape.x}
          y={shape.y}
          fill={shape.color}
          fontSize={fs}
          fontWeight={600}
          fontFamily="Inter, system-ui, sans-serif"
          style={{
            paintOrder: "stroke",
            stroke: shape.color === "#ffffff" ? "#111827" : "#ffffff",
            strokeWidth: 3,
            strokeOpacity: 0.85,
          }}
        >
          {shape.text.split("\n").map((line, i) => (
            <tspan key={i} x={shape.x} dy={i === 0 ? fs * 0.9 : fs * 1.25}>
              {line || " "}
            </tspan>
          ))}
        </text>
      );
      break;
    }
  }
  if (!selected) return node;
  const b = bounds(shape);
  return (
    <g>
      {node}
      <rect
        x={b.x - 6}
        y={b.y - 6}
        width={b.w + 12}
        height={b.h + 12}
        rx={6}
        fill="none"
        stroke="#3b82f6"
        strokeWidth={1.5}
        strokeDasharray="5 4"
        pointerEvents="none"
      />
    </g>
  );
}

function bounds(s: Shape) {
  if (s.type === "pen" || s.type === "marker") {
    const xs = s.points.map((p) => p[0]);
    const ys = s.points.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  if (s.type === "text") {
    const fs = textSize(s.size);
    const lines = s.text.split("\n");
    return {
      x: s.x,
      y: s.y,
      w: Math.max(...lines.map((l) => l.length)) * fs * 0.58,
      h: lines.length * fs * 1.25,
    };
  }
  const b = s as BoxShape;
  return {
    x: Math.min(b.x1, b.x2),
    y: Math.min(b.y1, b.y2),
    w: Math.abs(b.x2 - b.x1),
    h: Math.abs(b.y2 - b.y1),
  };
}

function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t =
    dx || dy
      ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)))
      : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Le point (x, y) touche-t-il le tracé, à `r` près ? */
function hits(s: Shape, x: number, y: number, r: number) {
  const pad = r + s.size;
  if (s.type === "pen" || s.type === "marker") {
    const reach = s.type === "marker" ? pad + s.size * 2 : pad;
    return s.points.some((p, i) => {
      const q = s.points[i + 1] ?? p;
      return segDist(x, y, p[0], p[1], q[0], q[1]) <= reach;
    });
  }
  if (s.type === "arrow") return segDist(x, y, s.x1, s.y1, s.x2, s.y2) <= pad;
  const b = bounds(s);
  if (s.type === "text")
    return x >= b.x - r && x <= b.x + b.w + r && y >= b.y - r && y <= b.y + b.h + r;
  if (s.type === "ellipse") {
    const rx = b.w / 2 || 1;
    const ry = b.h / 2 || 1;
    const n = Math.hypot((x - (b.x + rx)) / rx, (y - (b.y + ry)) / ry);
    return Math.abs(n - 1) * Math.min(rx, ry) <= pad;
  }
  const inside = x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
  const deep = x > b.x + pad && x < b.x + b.w - pad && y > b.y + pad && y < b.y + b.h - pad;
  return inside && !deep;
}

function translate(s: Shape, dx: number, dy: number): Shape {
  if (s.type === "pen" || s.type === "marker")
    return { ...s, points: s.points.map(([x, y, p]) => [x + dx, y + dy, p]) };
  if (s.type === "text") return { ...s, x: s.x + dx, y: s.y + dy };
  const b = s as BoxShape;
  return { ...b, x1: b.x1 + dx, y1: b.y1 + dy, x2: b.x2 + dx, y2: b.y2 + dy };
}

export function AnnotationLayer({
  shapes,
  onChange,
  tool,
  color,
  size,
  zoom,
  active,
}: {
  shapes: Shape[];
  /** Appelé à la fin de chaque geste : une entrée d'historique par geste. */
  onChange: (next: Shape[]) => void;
  tool: Tool;
  color: string;
  size: number;
  zoom: number;
  /** Mode modification : sinon le calque n'intercepte rien. */
  active: boolean;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [working, setWorking] = useState<Shape[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    id?: string;
    x: number;
    y: number;
    text: string;
  } | null>(null);
  const gesture = useRef<{
    kind: "draw" | "move" | "erase";
    x: number;
    y: number;
    id?: string;
  } | null>(null);

  const visible = working ?? shapes;

  useEffect(() => {
    if (!active || tool !== "move") setSelected(null);
  }, [active, tool]);

  // Suppr efface la forme sélectionnée.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && !editing) {
        e.preventDefault();
        onChange(shapes.filter((s) => s.id !== selected));
        setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, shapes, onChange, editing]);

  const local = (e: { clientX: number; clientY: number }) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
  };

  const topHit = (x: number, y: number, list: Shape[]) => {
    for (let i = list.length - 1; i >= 0; i--) if (hits(list[i]!, x, y, 6 / zoom)) return list[i]!;
    return null;
  };

  const commitText = () => {
    if (!editing) return;
    const text = editing.text.replace(/\s+$/, "");
    if (editing.id) {
      onChange(
        text
          ? shapes.map((s) => (s.id === editing.id && s.type === "text" ? { ...s, text } : s))
          : shapes.filter((s) => s.id !== editing.id),
      );
    } else if (text) {
      onChange([
        ...shapes,
        { id: uid(), type: "text", color, size, x: editing.x, y: editing.y, text },
      ]);
    }
    setEditing(null);
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!active || e.button > 0) return;
    // Un clic à côté du texte en cours le valide (via la perte de focus du champ).
    if (editing) return;
    const { x, y } = local(e);
    if (tool === "text") {
      const hit = topHit(x, y, shapes);
      if (hit?.type === "text") setEditing({ id: hit.id, x: hit.x, y: hit.y, text: hit.text });
      else setEditing({ x, y: y - textSize(size) * 0.6, text: "" });
      e.preventDefault();
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointeur déjà relâché */
    }
    if (tool === "move") {
      const hit = topHit(x, y, shapes);
      setSelected(hit?.id ?? null);
      if (hit) gesture.current = { kind: "move", x, y, id: hit.id };
      return;
    }
    if (tool === "eraser") {
      gesture.current = { kind: "erase", x, y };
      const hit = topHit(x, y, shapes);
      setWorking(hit ? shapes.filter((s) => s.id !== hit.id) : shapes);
      return;
    }
    gesture.current = { kind: "draw", x, y };
    const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
    setDraft(
      tool === "pen" || tool === "marker"
        ? { id: uid(), type: tool, color, size, points: [[x, y, pressure]] }
        : { id: uid(), type: tool, color, size, x1: x, y1: y, x2: x, y2: y },
    );
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    if (!g) return;
    const { x, y } = local(e);
    if (g.kind === "move" && g.id) {
      const dx = x - g.x;
      const dy = y - g.y;
      setWorking(shapes.map((s) => (s.id === g.id ? translate(s, dx, dy) : s)));
      return;
    }
    if (g.kind === "erase") {
      setWorking((cur) => {
        const list = cur ?? shapes;
        const hit = topHit(x, y, list);
        return hit ? list.filter((s) => s.id !== hit.id) : list;
      });
      return;
    }
    setDraft((d) => {
      if (!d) return d;
      if (d.type === "pen" || d.type === "marker") {
        const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
        return { ...d, points: [...d.points, [x, y, pressure]] };
      }
      if (!isBox(d)) return d;
      // Maj : forme régulière (carré, cercle) ou flèche alignée à 45°.
      if (e.shiftKey && d.type !== "arrow") {
        const side = Math.max(Math.abs(x - d.x1), Math.abs(y - d.y1));
        return {
          ...d,
          x2: d.x1 + Math.sign(x - d.x1 || 1) * side,
          y2: d.y1 + Math.sign(y - d.y1 || 1) * side,
        };
      }
      if (e.shiftKey && d.type === "arrow") {
        const a = Math.round(Math.atan2(y - d.y1, x - d.x1) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(x - d.x1, y - d.y1);
        return { ...d, x2: d.x1 + len * Math.cos(a), y2: d.y1 + len * Math.sin(a) };
      }
      return { ...d, x2: x, y2: y };
    });
  };

  const onPointerUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === "move" || g.kind === "erase") {
      if (working && working !== shapes) onChange(working);
      setWorking(null);
      return;
    }
    if (draft) {
      const tiny = isBox(draft) && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) < 4;
      if (!tiny) onChange([...shapes, draft]);
      setDraft(null);
    }
  };

  const cursor = !active
    ? undefined
    : tool === "move"
      ? "default"
      : tool === "text"
        ? "text"
        : tool === "eraser"
          ? "cell"
          : "crosshair";

  return (
    <>
      <svg
        ref={svgRef}
        className={cn(
          "absolute inset-0 h-full w-full overflow-visible",
          active ? "touch-none" : "pointer-events-none",
        )}
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          if (!active || tool !== "move") return;
          const { x, y } = local(e);
          const hit = topHit(x, y, shapes);
          if (hit?.type === "text") setEditing({ id: hit.id, x: hit.x, y: hit.y, text: hit.text });
        }}
      >
        {visible.map((s) =>
          editing?.id === s.id ? null : (
            <ShapeView key={s.id} shape={s} selected={s.id === selected} />
          ),
        )}
        {draft && <ShapeView shape={draft} />}
      </svg>

      {editing && (
        <textarea
          autoFocus
          value={editing.text}
          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
          onBlur={commitText}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setEditing(null);
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              commitText();
            }
          }}
          rows={Math.max(1, editing.text.split("\n").length)}
          placeholder="Votre texte"
          className="absolute z-10 min-w-[8rem] resize-none overflow-hidden rounded-md border-2 border-dashed border-primary/70 bg-background/90 px-1 font-semibold leading-[1.25] shadow-lg outline-none"
          style={{
            left: editing.x - 6,
            top: editing.y - 4,
            fontSize: textSize(size),
            color: shapes.find((s) => s.id === editing.id)?.color ?? color,
            width: `${Math.max(8, ...editing.text.split("\n").map((l) => l.length + 2))}ch`,
          }}
        />
      )}
    </>
  );
}
