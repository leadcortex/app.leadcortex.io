// frontend/components/file-viewer/text-editor.tsx
// Modification d'un fichier texte ou de code : un éditeur simple, sans fioritures.
// Champ texte natif : l'annulation (Ctrl+Z) et la recherche du navigateur marchent partout.

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Redo2, Undo2 } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { extensionOf } from "@/lib/ai/file-support";
import { WrapIcon } from "./tool-icons";
import { Tip } from "./viewer-ui";

const LANG_LABEL: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  py: "Python",
  json: "JSON",
  html: "HTML",
  css: "CSS",
  sql: "SQL",
  md: "Markdown",
  txt: "Texte brut",
  xml: "XML",
  yml: "YAML",
  yaml: "YAML",
  sh: "Shell",
  csv: "CSV",
};

export function TextEditor({
  initial,
  name,
  onChange,
  height,
  registerUndo,
}: {
  initial: string;
  name: string;
  onChange: (value: string) => void;
  height: number;
  /** Donne à la visionneuse de quoi annuler / rétablir depuis ses boutons. */
  registerUndo: (h: { undo: () => void; redo: () => void }) => void;
}) {
  const [value, setValue] = useState(initial);
  const [wrap, setWrap] = useState(
    () =>
      !["ts", "tsx", "js", "jsx", "json", "py", "css", "sql", "html"].includes(extensionOf(name)),
  );
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => value.split("\n").length, [value]);

  useEffect(() => {
    const el = areaRef.current;
    el?.focus({ preventScroll: true });
    const run = (cmd: "undo" | "redo") => () => {
      areaRef.current?.focus({ preventScroll: true });
      document.execCommand(cmd);
    };
    registerUndo({ undo: run("undo"), redo: run("redo") });
  }, [registerUndo]);

  const update = (next: string) => {
    setValue(next);
    onChange(next);
  };

  // Tab insère deux espaces (et reste annulable) ; Maj+Tab retire l'indentation de la ligne.
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const el = e.currentTarget;
    if (!e.shiftKey) {
      document.execCommand("insertText", false, "  ");
      return;
    }
    const start = el.value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    const head = el.value.slice(start, start + 2);
    const remove = head === "  " ? 2 : head.startsWith(" ") || head.startsWith("\t") ? 1 : 0;
    if (!remove) return;
    const caret = el.selectionStart;
    el.setSelectionRange(start, start + remove);
    document.execCommand("delete");
    el.setSelectionRange(Math.max(start, caret - remove), Math.max(start, caret - remove));
  };

  const btn =
    "grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground";

  return (
    <div
      className="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
      style={{ height }}
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border bg-surface/50 px-2">
        <span className="px-2 text-xs font-medium text-muted-foreground">
          {LANG_LABEL[extensionOf(name)] ?? extensionOf(name).toUpperCase()}
        </span>
        <span className="h-5 w-px bg-border" />
        <Tip label="Annuler (Ctrl Z)">
          <button
            type="button"
            aria-label="Annuler"
            className={btn}
            onClick={() => {
              areaRef.current?.focus();
              document.execCommand("undo");
            }}
          >
            <Undo2 className="size-4" />
          </button>
        </Tip>
        <Tip label="Rétablir (Ctrl Maj Z)">
          <button
            type="button"
            aria-label="Rétablir"
            className={btn}
            onClick={() => {
              areaRef.current?.focus();
              document.execCommand("redo");
            }}
          >
            <Redo2 className="size-4" />
          </button>
        </Tip>
        <Tip label={wrap ? "Ne plus couper les lignes" : "Couper les lignes longues"}>
          <button
            type="button"
            aria-label="Retour à la ligne"
            aria-pressed={wrap}
            className={cn(btn, wrap && "bg-secondary text-foreground")}
            onClick={() => setWrap((v) => !v)}
          >
            <WrapIcon className="size-4" />
          </button>
        </Tip>
        <span className="ml-auto pr-2 text-[11px] tabular-nums text-muted-foreground">
          {lines} ligne{lines > 1 ? "s" : ""} · {value.length.toLocaleString("fr-FR")} caractères
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1">
        {!wrap && (
          <div
            ref={gutterRef}
            aria-hidden
            className="w-12 shrink-0 select-none overflow-hidden border-r border-border bg-surface/40 py-3 pr-2 text-right font-mono text-[12.5px] leading-[1.7] text-muted-foreground/60"
          >
            {Array.from({ length: lines }, (_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        )}
        <textarea
          ref={areaRef}
          value={value}
          onChange={(e) => update(e.target.value)}
          onKeyDown={onKeyDown}
          onScroll={(e) => {
            if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
          }}
          spellCheck={
            !["ts", "tsx", "js", "jsx", "json", "py", "css", "sql", "html", "xml"].includes(
              extensionOf(name),
            )
          }
          wrap={wrap ? "soft" : "off"}
          aria-label={`Contenu de ${name}`}
          className={cn(
            "scroll-x-bar min-h-0 flex-1 resize-none bg-transparent px-4 py-3 font-mono text-[12.5px] leading-[1.7] text-foreground outline-none",
            wrap ? "whitespace-pre-wrap" : "whitespace-pre",
          )}
        />
      </div>
    </div>
  );
}
