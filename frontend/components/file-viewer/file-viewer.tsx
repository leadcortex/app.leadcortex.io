// frontend/components/file-viewer/file-viewer.tsx
// Visionneuse plein écran des fichiers (un clic sur une pièce jointe).
// Fond assombri en mode sombre, éclairci en mode clair. Zoom, navigation entre fichiers.
// « Modifier » s'adapte au fichier :
//   images, PDF, présentations → annotation (stylo, surligneur, formes, texte…) ;
//   SVG → éditeur vectoriel (flèche noire, flèche blanche, plume…) ;
//   code et texte brut → éditeur de texte simple ;
//   Word, OpenDocument, RTF → traitement de texte ;
//   CSV, Excel, ODS → tableur.

"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Minus,
  Paperclip,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { useTheme } from "@/lib/core/theme";
import { extensionOf } from "@/lib/ai/file-support";
import { FileKindIcon, getFileKind } from "@/components/ai-assistant/file-type-icons";
import { AnnotationLayer, COLORS, SIZES, type Shape, type Tool } from "./annotations";
import { FilePreview, layoutFor, previewKind, type PreviewKind } from "./file-preview";
import { RichEditor } from "./rich-editor";
import { SheetEditor } from "./sheet-editor";
import { TextEditor } from "./text-editor";
import {
  ArrowIcon,
  EllipseIcon,
  EraserIcon,
  MarkerIcon,
  PenIcon,
  PointerIcon,
  RectIcon,
  TextIcon,
} from "./tool-icons";
import { useUndoSink } from "./use-undo-sink";
import { VectorEditor } from "./vector-editor";
import { Tip } from "./viewer-ui";

export type ViewerFile = { id: string; name: string; size: number; url?: string };
export type EditedFile = { blob: Blob; name: string };

type EditMode = "annotate" | "vector" | "text" | "rich" | "sheet";

function editModeFor(kind: PreviewKind, name: string): EditMode | null {
  if (kind === "image") return extensionOf(name) === "svg" ? "vector" : "annotate";
  if (kind === "pdf" || kind === "slides") return "annotate";
  if (kind === "text" || kind === "markdown") return "text";
  if (kind === "docx" || kind === "odt" || kind === "rtf") return "rich";
  if (kind === "sheet") return "sheet";
  return null;
}

const EDIT_LABEL: Record<EditMode, string> = {
  annotate: "Annoter",
  vector: "Modifier le dessin",
  text: "Modifier le texte",
  rich: "Modifier le document",
  sheet: "Modifier le tableau",
};

const ZOOMS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const clampZoom = (z: number) => Math.min(4, Math.max(0.25, z));

const TOOLS: {
  id: Tool;
  label: string;
  key: string;
  icon: (p: { className?: string }) => React.ReactNode;
}[] = [
  { id: "move", label: "Sélectionner et déplacer", key: "V", icon: PointerIcon },
  { id: "pen", label: "Stylo", key: "P", icon: PenIcon },
  { id: "marker", label: "Surligneur", key: "H", icon: MarkerIcon },
  { id: "arrow", label: "Flèche", key: "A", icon: ArrowIcon },
  { id: "rect", label: "Rectangle", key: "R", icon: RectIcon },
  { id: "ellipse", label: "Ellipse", key: "O", icon: EllipseIcon },
  { id: "text", label: "Texte", key: "T", icon: TextIcon },
  { id: "eraser", label: "Gomme", key: "E", icon: EraserIcon },
];

const MIME: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

const HEADER_BTN =
  "grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

function save(href: string, fileName: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function FileViewer({
  files,
  index,
  onIndexChange,
  onClose,
  resolve,
  store,
  edits,
  onSave,
  canReplace,
}: {
  files: ViewerFile[];
  index: number;
  onIndexChange: (next: number) => void;
  onClose: () => void;
  /** Contenu du fichier (fichier joint, image, fichier de démo…). */
  resolve: (file: ViewerFile) => Promise<Blob | null>;
  /** Annotations gardées entre deux ouvertures, par fichier. */
  store: Map<string, Shape[]>;
  /** Versions modifiées gardées entre deux ouvertures, par fichier. */
  edits: Map<string, EditedFile>;
  /** Ajoute (ou remplace) la version modifiée dans le message en cours. */
  onSave?: (file: ViewerFile, out: File, replace: boolean) => void;
  /** Le fichier est-il dans le message en cours d'écriture (on peut alors le remplacer) ? */
  canReplace?: (id: string) => boolean;
}) {
  const { resolved: theme } = useTheme();
  const file = files[index]!;
  const [nested, setNested] = useState<{ name: string; blob: Blob } | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[1]!.value);
  const [size, setSize] = useState(SIZES[1]!.value);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [busy, setBusy] = useState<"export" | "attach" | "save" | null>(null);
  const [, bump] = useState(0);
  const [textInitial, setTextInitial] = useState<string | null>(null);
  const textValue = useRef("");
  const exportRef = useRef<(() => Promise<Blob>) | null>(null);
  const [chromeHost, setChromeHost] = useState<HTMLDivElement | null>(null);
  const sink = useUndoSink();

  const key = nested ? `${file.id}::${nested.name}` : file.id;
  const edited = edits.get(key);
  const name = edited?.name ?? nested?.name ?? file.name;
  const rawBlob = edited?.blob ?? nested?.blob ?? blob;
  const ext = extensionOf(name);
  // Un fichier déposé sans type (fréquent pour les SVG) ne s'afficherait pas en image.
  const shownBlob = useMemo(
    () =>
      rawBlob && MIME[ext] && rawBlob.type !== MIME[ext]
        ? new Blob([rawBlob], { type: MIME[ext] })
        : rawBlob,
    [rawBlob, ext],
  );
  const kind = previewKind(name);
  const layout = layoutFor(kind);
  const mode = shownBlob ? editModeFor(kind, name) : null;
  const panelMode = editing && (mode === "text" || mode === "rich" || mode === "sheet");

  const [shapes, setShapes] = useState<Shape[]>(() => store.get(key) ?? []);
  const history = useRef<{ past: Shape[][]; future: Shape[][] }>({ past: [], future: [] });

  useEffect(() => {
    setShapes(store.get(key) ?? []);
    history.current = { past: [], future: [] };
    setZoom(1);
    setEditing(false);
  }, [key, store]);

  const commit = useCallback(
    (next: Shape[]) => {
      history.current.past.push(shapes);
      history.current.future = [];
      setShapes(next);
      store.set(key, next);
      sink.record();
      bump((n) => n + 1);
    },
    [shapes, store, key, sink],
  );

  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const annotUndo = useCallback(() => {
    const prev = history.current.past.pop();
    if (!prev) return;
    history.current.future.push(shapesRef.current);
    setShapes(prev);
    store.set(key, prev);
    bump((n) => n + 1);
  }, [store, key]);
  const annotRedo = useCallback(() => {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push(shapesRef.current);
    setShapes(next);
    store.set(key, next);
    bump((n) => n + 1);
  }, [store, key]);

  // Historique branché sur le champ invisible (Ctrl+Z fiable partout).
  useEffect(() => {
    if (!editing) {
      sink.bind(null);
      return;
    }
    if (mode === "annotate") {
      sink.bind({ undo: annotUndo, redo: annotRedo });
      sink.focus();
    }
  }, [editing, mode, sink, annotUndo, annotRedo]);

  const registerNativeUndo = useCallback(
    (h: { undo: () => void; redo: () => void }) => sink.bind(h, true),
    [sink],
  );

  // Contenu du fichier courant.
  useEffect(() => {
    let alive = true;
    setNested(null);
    setBlob(null);
    setLoading(true);
    resolve(file)
      .then((b) => alive && setBlob(b))
      .catch(() => alive && setBlob(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [file, resolve]);

  // Texte à modifier (éditeur de texte).
  useEffect(() => {
    if (!editing || mode !== "text" || !shownBlob) {
      setTextInitial(null);
      return;
    }
    let alive = true;
    shownBlob.text().then((t) => {
      if (!alive) return;
      textValue.current = t;
      setTextInitial(t);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, mode, key, edited]);

  // Bloque le défilement de la page derrière.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Place disponible et taille de la feuille.
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 800, h: 600, pad: 40 });
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => {
      const pad = el.clientWidth < 640 ? 12 : 40;
      setRoom({ w: el.clientWidth, h: el.clientHeight, pad });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStageSize({ w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const wide = room.w >= 1024;
  const vectorEditing = editing && mode === "vector";
  const insetLeft = vectorEditing && wide ? 80 : 0;
  const insetRight = vectorEditing && wide ? 280 : 0;
  const bottomRoom =
    editing && mode === "annotate" ? (room.w < 640 ? 132 : 88) : vectorEditing && !wide ? 84 : 0;
  const fitW = Math.max(160, room.w - room.pad * 2 - insetLeft - insetRight);
  const fitH = Math.max(160, room.h - room.pad * 2 - bottomRoom);
  const stageWidth =
    layout === "page" || mode === "vector"
      ? Math.min(fitW, mode === "vector" ? 1000 : 880)
      : undefined;

  const stepZoom = useCallback((dir: 1 | -1) => {
    setZoom((z) => {
      const list =
        dir > 0 ? ZOOMS.filter((v) => v > z + 0.001) : ZOOMS.filter((v) => v < z - 0.001).reverse();
      return list[0] ?? z;
    });
  }, []);

  const go = useCallback(
    (dir: 1 | -1) => {
      const next = index + dir;
      if (next >= 0 && next < files.length) onIndexChange(next);
    },
    [index, files.length, onIndexChange],
  );

  const outName = () => {
    const base = name.replace(/\.[^.]+$/, "");
    if (mode === "rich" && !["docx", "docm", "dotx", "dotm"].includes(ext)) return `${base}.docx`;
    if (mode === "sheet" && ext === "numbers") return `${base}.xlsx`;
    return name;
  };

  const startEditing = () => {
    setDirty(false);
    setPaletteOpen(false);
    setEditing(true);
  };

  const finishEditing = async (keep: boolean) => {
    if (keep && dirty && mode !== "annotate") {
      setBusy("save");
      try {
        const out =
          mode === "text"
            ? new Blob([textValue.current], { type: shownBlob?.type || "text/plain" })
            : await exportRef.current?.();
        if (out) {
          edits.set(key, { blob: out, name: outName() });
          toast.success("Modifications enregistrées");
        }
      } catch {
        toast.error("Les modifications n'ont pas pu être enregistrées");
        setBusy(null);
        return;
      }
      setBusy(null);
    }
    setEditing(false);
    setDirty(false);
    setPaletteOpen(false);
    bump((n) => n + 1);
  };

  // Clavier.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const isSink = sink.isSink(target);
      const inField =
        !isSink && !!target?.closest("textarea, input, select, [contenteditable='true']");
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") {
        if (inField) return;
        e.preventDefault();
        if (paletteOpen) setPaletteOpen(false);
        else if (editing) void finishEditing(true);
        else if (nested) setNested(null);
        else onClose();
        return;
      }
      if (inField) return;
      if (mod && (k === "z" || k === "y")) {
        if (isSink) return; // l'annulation native du champ invisible s'en charge
        e.preventDefault();
        if (k === "y" || e.shiftKey) sink.redo();
        else sink.undo();
        return;
      }
      if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        stepZoom(1);
        return;
      }
      if (mod && e.key === "-") {
        e.preventDefault();
        stepZoom(-1);
        return;
      }
      if (mod && e.key === "0") {
        e.preventDefault();
        setZoom(1);
        return;
      }
      if (mod || e.altKey) return;
      if (!editing && e.key === "ArrowLeft") go(-1);
      if (!editing && e.key === "ArrowRight") go(1);
      if (editing && mode === "annotate") {
        const t = TOOLS.find((x) => x.key.toLowerCase() === k);
        if (t) setTool(t.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Ctrl + molette : zoom. Deux doigts : zoom. Glisser d'un doigt sur les côtés : fichier suivant.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clampZoom(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    };
    let pinch: { dist: number; zoom: number } | null = null;
    let swipe: { x: number; y: number; t: number } | null = null;
    const dist = (t: TouchList) =>
      Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinch = { dist: dist(e.touches), zoom: zoomRef.current };
        swipe = null;
      } else if (e.touches.length === 1 && !editingRef.current) {
        swipe = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY, t: Date.now() };
      }
    };
    const onMove = (e: TouchEvent) => {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        setZoom(clampZoom((pinch.zoom * dist(e.touches)) / pinch.dist));
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
      if (swipe && e.changedTouches.length === 1 && zoomRef.current <= 1.01) {
        const dx = e.changedTouches[0]!.clientX - swipe.x;
        const dy = e.changedTouches[0]!.clientY - swipe.y;
        const horizontalFit = el.scrollWidth <= el.clientWidth + 2;
        if (horizontalFit && Math.abs(dx) > 70 && Math.abs(dy) < 50 && Date.now() - swipe.t < 600) {
          goRef.current(dx < 0 ? 1 : -1);
        }
      }
      swipe = null;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
    };
  }, []);

  const baseName = name.replace(/\.[^.]+$/, "");

  const renderPng = async () => {
    const stage = stageRef.current;
    if (!stage) throw new Error("Aperçu introuvable");
    const { toPng } = await import("html-to-image");
    return toPng(stage, {
      pixelRatio: Math.min(3, (window.devicePixelRatio || 1) * 1.5),
      cacheBust: true,
      skipFonts: true,
      style: { transform: "none", margin: "0" },
      width: stage.offsetWidth,
      height: stage.offsetHeight,
    });
  };

  const annotated = shapes.length > 0;
  const hasChanges = annotated || !!edited;

  const download = async () => {
    if (annotated) {
      setBusy("export");
      try {
        save(await renderPng(), `${baseName}-annote.png`);
        toast.success("Version annotée téléchargée");
      } catch {
        toast.error("L'export a échoué");
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!shownBlob) {
      toast.info("Ce fichier n'est pas disponible au téléchargement");
      return;
    }
    const url = URL.createObjectURL(shownBlob);
    save(url, name);
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const replace = !nested && !!canReplace?.(file.id);

  const attach = async () => {
    if (!onSave) return;
    setBusy("attach");
    try {
      let out: File;
      if (annotated) {
        const res = await fetch(await renderPng());
        out = new File([await res.blob()], `${baseName}-annote.png`, { type: "image/png" });
      } else if (edited) {
        out = new File([edited.blob], edited.name, { type: edited.blob.type });
      } else return;
      onSave(file, out, replace && !annotated);
      toast.success(
        replace && !annotated ? "Fichier remplacé dans le message" : "Ajouté au message",
      );
    } catch {
      toast.error("L'ajout a échoué");
    } finally {
      setBusy(null);
    }
  };

  const revert = () => {
    edits.delete(key);
    store.delete(key);
    setShapes([]);
    history.current = { past: [], future: [] };
    bump((n) => n + 1);
    toast.success("Version d'origine rétablie");
  };

  const meta = [
    ext.toUpperCase() || "Fichier",
    formatSize(
      edited ? edited.blob.size : nested ? nested.blob.size : file.size || blob?.size || 0,
    ),
    edited ? "modifié" : null,
    files.length > 1 && !nested ? `${index + 1} / ${files.length}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const dark = theme === "dark";
  const panelH = Math.max(240, room.h - (room.w < 640 ? 16 : 48));
  const panelW = Math.min(room.w - (room.w < 640 ? 16 : 48), 1100);

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Aperçu de ${name}`}
      tabIndex={-1}
      ref={(el) => {
        if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
      }}
      onPointerUpCapture={() => {
        if (!editing || !(mode === "annotate" || mode === "vector" || mode === "sheet")) return;
        window.setTimeout(() => {
          const active = document.activeElement as HTMLElement | null;
          if (!active?.closest("textarea, input, select, [contenteditable='true']")) sink.focus();
        }, 0);
      }}
      className={cn(
        "fixed inset-0 z-[250] flex flex-col text-foreground outline-none animate-[fade-in-up_180ms_ease-out_both]",
        dark ? "bg-black/85" : "bg-white/80",
        "backdrop-blur-xl",
      )}
    >
      {sink.element}
      <header
        className={cn(
          "flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:gap-2 sm:px-4",
          dark ? "border-white/10 bg-black/40" : "border-black/5 bg-white/70",
        )}
      >
        {nested ? (
          <button
            type="button"
            onClick={() => setNested(null)}
            className={HEADER_BTN}
            aria-label={`Revenir à ${file.name}`}
          >
            <ChevronLeft className="size-4" />
          </button>
        ) : null}
        <FileKindIcon kind={getFileKind(name)} name={name} size={28} className="ml-1 shrink-0" />
        <div className="ml-1.5 min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">{name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {nested ? `Dans ${file.name} · ` : ""}
            {meta}
          </p>
        </div>

        {!panelMode && (
          <div className="hidden items-center rounded-lg border border-border bg-background/70 md:flex">
            <Tip label="Dézoomer (Ctrl -)">
              <button
                type="button"
                onClick={() => stepZoom(-1)}
                disabled={zoom <= 0.25}
                className={cn(HEADER_BTN, "size-8")}
                aria-label="Dézoomer"
              >
                <Minus className="size-3.5" />
              </button>
            </Tip>
            <Tip label="Taille réelle (Ctrl 0)">
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="h-8 min-w-12 px-1 text-xs font-medium tabular-nums text-muted-foreground hover:text-foreground"
              >
                {Math.round(zoom * 100)} %
              </button>
            </Tip>
            <Tip label="Zoomer (Ctrl +)">
              <button
                type="button"
                onClick={() => stepZoom(1)}
                disabled={zoom >= 4}
                className={cn(HEADER_BTN, "size-8")}
                aria-label="Zoomer"
              >
                <Plus className="size-3.5" />
              </button>
            </Tip>
          </div>
        )}

        {editing && mode !== "annotate" && (
          <button
            type="button"
            onClick={() => void finishEditing(false)}
            className="inline-flex h-9 shrink-0 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
          >
            Annuler
          </button>
        )}

        {mode && (
          <button
            type="button"
            onClick={() => (editing ? void finishEditing(true) : startEditing())}
            aria-pressed={editing}
            disabled={busy === "save"}
            title=""
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
              editing
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "border border-border bg-background/70 hover:bg-secondary/70",
            )}
          >
            {busy === "save" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <PenIcon className={cn("size-3.5", editing && "max-sm:hidden")} />
            )}
            {editing ? (mode === "annotate" ? "Terminer" : "Enregistrer") : "Modifier"}
          </button>
        )}

        {!editing && hasChanges && onSave && (
          <button
            type="button"
            onClick={attach}
            disabled={busy !== null}
            className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-background/70 px-3 text-sm font-medium transition-colors hover:bg-secondary/70 sm:inline-flex"
          >
            {busy === "attach" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Paperclip className="size-3.5" />
            )}
            {replace && !annotated ? "Remplacer dans le message" : "Joindre au message"}
          </button>
        )}
        {!editing && hasChanges && (
          <Tip label="Revenir à l'original">
            <button
              type="button"
              onClick={revert}
              className={HEADER_BTN}
              aria-label="Revenir à l'original"
            >
              <RotateCcw className="size-4" />
            </button>
          </Tip>
        )}

        <Tip
          label={
            annotated
              ? "Télécharger avec les annotations"
              : edited
                ? "Télécharger la version modifiée"
                : "Télécharger"
          }
        >
          <button
            type="button"
            onClick={download}
            disabled={busy !== null}
            className={cn(HEADER_BTN, editing && "max-sm:hidden")}
            aria-label="Télécharger"
          >
            {busy === "export" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
          </button>
        </Tip>
        <Tip label="Fermer (Échap)">
          <button
            type="button"
            onClick={onClose}
            className={HEADER_BTN}
            aria-label="Fermer l'aperçu"
          >
            <X className="size-4" />
          </button>
        </Tip>
      </header>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollerRef}
          className={cn(
            "scroll-x-bar absolute inset-0 overflow-auto overscroll-contain",
            panelMode && "invisible",
          )}
          onClick={(e) => {
            if (!editing && e.target === e.currentTarget) onClose();
          }}
        >
          <div
            className={cn(
              "flex min-h-full w-max min-w-full justify-center",
              layout === "media" && !vectorEditing ? "items-center" : "items-start",
            )}
            style={{
              padding: room.pad,
              paddingBottom: room.pad + bottomRoom,
              paddingLeft: room.pad + insetLeft,
              paddingRight: room.pad + insetRight,
            }}
            onClick={(e) => {
              if (!editing && e.target === e.currentTarget) onClose();
            }}
          >
            <div
              className="relative shrink-0"
              style={{ width: stageSize.w * zoom, height: stageSize.h * zoom }}
            >
              <div
                ref={stageRef}
                className="absolute left-0 top-0 origin-top-left"
                style={{
                  transform: `scale(${zoom})`,
                  width: stageWidth ?? "max-content",
                  minWidth: layout === "wide" ? Math.min(fitW, 560) : undefined,
                }}
              >
                {loading ? (
                  <div className="flex w-[min(420px,calc(100vw-2rem))] items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Ouverture du fichier…
                  </div>
                ) : vectorEditing && shownBlob ? (
                  <VectorEditor
                    key={`vector-${key}`}
                    blob={shownBlob}
                    width={stageWidth ?? fitW}
                    zoom={zoom}
                    chromeHost={chromeHost}
                    scrollerRef={scrollerRef}
                    exportRef={exportRef}
                    onDirty={() => setDirty(true)}
                    sink={sink}
                  />
                ) : (
                  <FilePreview
                    key={`${key}-${edited ? edited.blob.size : 0}`}
                    name={name}
                    blob={shownBlob}
                    fitWidth={fitW}
                    fitHeight={fitH}
                    onOpenEntry={(entryName, entryBlob) =>
                      setNested({ name: entryName, blob: entryBlob })
                    }
                  />
                )}
                {mode === "annotate" || annotated ? (
                  <AnnotationLayer
                    shapes={shapes}
                    onChange={commit}
                    tool={tool}
                    color={color}
                    size={size}
                    zoom={zoom}
                    active={editing && mode === "annotate"}
                  />
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {panelMode && shownBlob && (
          <div className="absolute inset-0 flex justify-center overflow-hidden p-2 sm:p-6">
            <div style={{ width: panelW }}>
              {mode === "text" ? (
                textInitial === null ? (
                  <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Ouverture du texte…
                  </div>
                ) : (
                  <TextEditor
                    key={`text-${key}`}
                    initial={textInitial}
                    name={name}
                    height={panelH}
                    registerUndo={registerNativeUndo}
                    onChange={(v) => {
                      textValue.current = v;
                      setDirty(true);
                    }}
                  />
                )
              ) : mode === "rich" ? (
                <RichEditor
                  key={`rich-${key}`}
                  blob={shownBlob}
                  name={name}
                  height={panelH}
                  exportRef={exportRef}
                  onDirty={() => setDirty(true)}
                  registerUndo={registerNativeUndo}
                />
              ) : (
                <SheetEditor
                  key={`sheet-${key}`}
                  blob={shownBlob}
                  name={name}
                  height={panelH}
                  exportRef={exportRef}
                  onDirty={() => setDirty(true)}
                  sink={sink}
                />
              )}
            </div>
          </div>
        )}

        <div ref={setChromeHost} className="pointer-events-none absolute inset-0" />

        {files.length > 1 && !nested && !editing && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={index === 0}
              aria-label="Fichier précédent"
              className="absolute left-3 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-background/90 shadow-lg transition-colors hover:bg-secondary disabled:hidden sm:grid"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={index === files.length - 1}
              aria-label="Fichier suivant"
              className="absolute right-3 top-1/2 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-border bg-background/90 shadow-lg transition-colors hover:bg-secondary disabled:hidden sm:grid"
            >
              <ChevronRight className="size-4" />
            </button>
          </>
        )}

        {editing && mode === "annotate" && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="pointer-events-auto relative max-w-full">
              {paletteOpen && (
                <div className="absolute bottom-full left-1/2 mb-2 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-2xl border border-border bg-background p-3 shadow-2xl">
                  <p className="mb-2 text-[11px] font-medium text-muted-foreground">Couleur</p>
                  <div className="grid grid-cols-8 gap-1.5">
                    {COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setColor(c.value)}
                        aria-label={c.label}
                        aria-pressed={color === c.value}
                        className={cn(
                          "grid size-8 place-items-center rounded-full transition-transform hover:scale-110",
                          color === c.value &&
                            "ring-2 ring-primary ring-offset-2 ring-offset-background",
                        )}
                      >
                        <span
                          className="size-6 rounded-full border border-black/15"
                          style={{ background: c.value }}
                        />
                      </button>
                    ))}
                  </div>
                  <p className="mb-2 mt-3 text-[11px] font-medium text-muted-foreground">
                    Épaisseur
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SIZES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => setSize(s.value)}
                        aria-pressed={size === s.value}
                        className={cn(
                          "flex h-9 items-center justify-center gap-2 rounded-lg border text-xs transition-colors",
                          size === s.value
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border text-muted-foreground hover:bg-secondary/60",
                        )}
                      >
                        <span
                          className="rounded-full bg-current"
                          style={{ width: s.value * 1.6 + 2, height: s.value * 1.6 + 2 }}
                        />
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div
                role="toolbar"
                aria-label="Outils d'annotation"
                className="flex max-w-[calc(100vw-1rem)] flex-wrap items-center justify-center gap-0.5 rounded-2xl border border-border bg-background/95 p-1.5 shadow-2xl backdrop-blur sm:flex-nowrap"
              >
                {TOOLS.map((t) => (
                  <Tip key={t.id} label={`${t.label} (${t.key})`}>
                    <button
                      type="button"
                      onClick={() => setTool(t.id)}
                      aria-label={t.label}
                      aria-pressed={tool === t.id}
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-xl transition-colors sm:size-10",
                        tool === t.id
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
                      )}
                    >
                      {t.icon({ className: "size-[18px]" })}
                    </button>
                  </Tip>
                ))}
                <span className="mx-1 hidden h-6 w-px shrink-0 bg-border sm:block" />
                <Tip label="Couleur et épaisseur">
                  <button
                    type="button"
                    onClick={() => setPaletteOpen((v) => !v)}
                    aria-label="Couleur et épaisseur"
                    aria-expanded={paletteOpen}
                    className="grid size-9 shrink-0 place-items-center rounded-xl transition-colors hover:bg-secondary/70 sm:size-10"
                  >
                    <span
                      className="grid size-6 place-items-center rounded-full border border-black/15"
                      style={{ background: color }}
                    >
                      <span
                        className="rounded-full"
                        style={{
                          width: size + 2,
                          height: size + 2,
                          background: color === "#ffffff" ? "#111827" : "#ffffff",
                        }}
                      />
                    </span>
                  </button>
                </Tip>
                <span className="mx-1 hidden h-6 w-px shrink-0 bg-border sm:block" />
                <Tip label="Annuler (Ctrl Z)">
                  <button
                    type="button"
                    onClick={sink.undo}
                    disabled={!history.current.past.length}
                    aria-label="Annuler"
                    className={cn(HEADER_BTN, "size-9 rounded-xl sm:size-10")}
                  >
                    <Undo2 className="size-[18px]" />
                  </button>
                </Tip>
                <Tip label="Rétablir (Ctrl Maj Z)">
                  <button
                    type="button"
                    onClick={sink.redo}
                    disabled={!history.current.future.length}
                    aria-label="Rétablir"
                    className={cn(HEADER_BTN, "size-9 rounded-xl sm:size-10")}
                  >
                    <Redo2 className="size-[18px]" />
                  </button>
                </Tip>
                <Tip label="Tout effacer">
                  <button
                    type="button"
                    onClick={() => commit([])}
                    disabled={!shapes.length}
                    aria-label="Tout effacer"
                    className={cn(HEADER_BTN, "size-9 rounded-xl sm:size-10")}
                  >
                    <Trash2 className="size-[18px]" />
                  </button>
                </Tip>
                {onSave && (
                  <>
                    <span className="mx-1 hidden h-6 w-px shrink-0 bg-border sm:block" />
                    <button
                      type="button"
                      onClick={attach}
                      disabled={!shapes.length || busy !== null}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-foreground transition-colors hover:bg-secondary/70 disabled:opacity-40 sm:h-10"
                    >
                      {busy === "attach" ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Paperclip className="size-4" />
                      )}
                      <span className="whitespace-nowrap">
                        Joindre<span className="hidden sm:inline"> au message</span>
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        <span className="sr-only" aria-live="polite">
          {editing && mode ? EDIT_LABEL[mode] : ""}
        </span>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
