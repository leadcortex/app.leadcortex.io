// frontend/components/file-viewer/rich-editor.tsx
// Modification d'un document (Word, OpenDocument, RTF) comme dans un traitement de texte :
// styles de paragraphe, taille, gras, italique, souligné, barré, couleur du texte,
// surligneur, pinceau (reproduire la mise en forme), listes, alignement, retraits.
// L'enregistrement produit un vrai fichier .docx.

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Redo2, Undo2 } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { extensionOf } from "@/lib/ai/file-support";
import { buildDocx, htmlToWordBody } from "@/lib/files/docx-writer";
import {
  AlignIcon,
  BoldIcon,
  BulletsIcon,
  ClearFormatIcon,
  HighlightIcon,
  IndentIcon,
  ItalicIcon,
  NumbersIcon,
  PaintbrushIcon,
  StrikeIcon,
  TextColorIcon,
  UnderlineIcon,
} from "./tool-icons";
import { ColorGrid, Divider, HIGHLIGHTS, Popover, Tip, ToolButton } from "./viewer-ui";

type State = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  ul: boolean;
  ol: boolean;
  align: "left" | "center" | "right" | "justify";
  block: string;
};

const BLOCKS = [
  { value: "p", label: "Paragraphe", cls: "text-sm" },
  { value: "h1", label: "Titre 1", cls: "text-xl font-bold" },
  { value: "h2", label: "Titre 2", cls: "text-lg font-bold" },
  { value: "h3", label: "Titre 3", cls: "text-base font-semibold" },
  { value: "blockquote", label: "Citation", cls: "text-sm italic text-muted-foreground" },
];

const SIZES = [
  { value: "2", label: "Petit" },
  { value: "3", label: "Normal" },
  { value: "4", label: "Moyen" },
  { value: "5", label: "Grand" },
  { value: "6", label: "Très grand" },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function loadInto(host: HTMLElement, blob: Blob, name: string): Promise<HTMLElement[]> {
  const ext = extensionOf(name);
  host.replaceChildren();
  if (ext === "docx" || ext === "docm" || ext === "dotx" || ext === "dotm") {
    const { renderAsync } = await import("docx-preview");
    await renderAsync(blob, host, undefined, {
      className: "docx",
      inWrapper: false,
      ignoreWidth: true,
      ignoreHeight: true,
      breakPages: false,
      renderHeaders: false,
      renderFooters: false,
      useBase64URL: true,
    });
    const articles = Array.from(host.querySelectorAll<HTMLElement>("section.docx > article"));
    return articles.length
      ? articles
      : Array.from(host.querySelectorAll<HTMLElement>("section.docx"));
  }
  let html = "";
  if (ext === "odt" || ext === "ott") {
    const { default: JSZip } = await import("jszip");
    const xml = await (await JSZip.loadAsync(blob)).file("content.xml")?.async("text");
    const doc = new DOMParser().parseFromString(xml ?? "", "application/xml");
    const walk = (el: Element) => {
      for (const child of Array.from(el.children)) {
        if (child.localName === "h") html += `<h2>${esc(child.textContent ?? "")}</h2>`;
        else if (child.localName === "p")
          html += `<p>${esc(child.textContent ?? "") || "<br>"}</p>`;
        else if (child.localName === "list-item")
          html += `<ul><li>${esc(child.textContent ?? "")}</li></ul>`;
        else walk(child);
      }
    };
    walk(doc.documentElement);
  } else {
    const raw = await blob.text();
    const text = raw
      .replace(/\\par[d]?/g, "\n")
      .replace(/\{\\\*[^{}]*\}/g, "")
      .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\[a-z]+-?\d* ?/gi, "")
      .replace(/[{}]/g, "")
      .trim();
    html = text
      .split("\n")
      .map((l) => `<p>${esc(l) || "<br>"}</p>`)
      .join("");
  }
  const article = document.createElement("article");
  article.className = "rich-plain";
  article.innerHTML = html || "<p><br></p>";
  host.appendChild(article);
  return [article];
}

export function RichEditor({
  blob,
  name,
  height,
  exportRef,
  onDirty,
  registerUndo,
}: {
  blob: Blob;
  name: string;
  height: number;
  exportRef: React.MutableRefObject<(() => Promise<Blob>) | null>;
  onDirty: () => void;
  registerUndo: (h: { undo: () => void; redo: () => void }) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editables = useRef<HTMLElement[]>([]);
  const range = useRef<Range | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [state, setState] = useState<State>({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    ul: false,
    ol: false,
    align: "left",
    block: "p",
  });
  const [menu, setMenu] = useState<"block" | "size" | "color" | "highlight" | null>(null);
  const [textColor, setTextColor] = useState("#ef4444");
  const [highlight, setHighlight] = useState(HIGHLIGHTS[0]!);
  const [painter, setPainter] = useState<null | {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    fore: string;
    back: string;
  }>(null);

  const inEditor = (node: Node | null) =>
    !!node && editables.current.some((el) => el.contains(node));

  const restore = useCallback(() => {
    const target = editables.current[0];
    if (!target) return;
    const sel = window.getSelection();
    const r = range.current;
    if (r && inEditor(r.startContainer)) {
      const host = editables.current.find((el) => el.contains(r.startContainer)) ?? target;
      host.focus({ preventScroll: true });
      sel?.removeAllRanges();
      sel?.addRange(r);
    } else target.focus({ preventScroll: true });
  }, []);

  const refresh = useCallback(() => {
    const q = (c: string) => {
      try {
        return document.queryCommandState(c);
      } catch {
        return false;
      }
    };
    const block = String(document.queryCommandValue("formatBlock") || "p").toLowerCase();
    setState({
      bold: q("bold"),
      italic: q("italic"),
      underline: q("underline"),
      strike: q("strikeThrough"),
      ul: q("insertUnorderedList"),
      ol: q("insertOrderedList"),
      align: q("justifyCenter")
        ? "center"
        : q("justifyRight")
          ? "right"
          : q("justifyFull")
            ? "justify"
            : "left",
      block: ["h1", "h2", "h3", "blockquote"].includes(block) ? block : "p",
    });
  }, []);

  const exec = useCallback(
    (command: string, value?: string) => {
      restore();
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand(command, false, value);
      const sel = window.getSelection();
      if (sel?.rangeCount) range.current = sel.getRangeAt(0).cloneRange();
      onDirty();
      refresh();
    },
    [restore, onDirty, refresh],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let alive = true;
    setStatus("loading");
    loadInto(host, blob, name)
      .then((roots) => {
        if (!alive) return;
        roots.forEach((el) => {
          el.contentEditable = "true";
          el.spellcheck = true;
          el.classList.add("outline-none");
        });
        editables.current = roots;
        setStatus("ready");
        roots[0]?.focus({ preventScroll: true });
      })
      .catch(() => alive && setStatus("error"));
    return () => {
      alive = false;
    };
  }, [blob, name]);

  useEffect(() => {
    exportRef.current = async () => buildDocx(htmlToWordBody(editables.current));
    registerUndo({ undo: () => exec("undo"), redo: () => exec("redo") });
    return () => {
      exportRef.current = null;
    };
  }, [exportRef, registerUndo, exec]);

  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      if (!sel?.rangeCount || !inEditor(sel.anchorNode)) return;
      range.current = sel.getRangeAt(0).cloneRange();
      refresh();
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, [refresh]);

  // Pinceau : la prochaine sélection reçoit la mise en forme copiée.
  const applyPainter = () => {
    if (!painter) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !inEditor(sel.anchorNode)) return;
    document.execCommand("styleWithCSS", false, "true");
    const toggle = (cmd: string, want: boolean) => {
      if (document.queryCommandState(cmd) !== want) document.execCommand(cmd);
    };
    toggle("bold", painter.bold);
    toggle("italic", painter.italic);
    toggle("underline", painter.underline);
    toggle("strikeThrough", painter.strike);
    if (painter.fore) document.execCommand("foreColor", false, painter.fore);
    if (painter.back && !/rgba\(0, 0, 0, 0\)|transparent/.test(painter.back))
      document.execCommand("hiliteColor", false, painter.back);
    setPainter(null);
    onDirty();
    refresh();
  };

  const startPainter = () => {
    if (painter) {
      setPainter(null);
      return;
    }
    restore();
    setPainter({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      strike: document.queryCommandState("strikeThrough"),
      fore: String(document.queryCommandValue("foreColor") || ""),
      back: String(
        document.queryCommandValue("hiliteColor") || document.queryCommandValue("backColor") || "",
      ),
    });
  };

  const keep = (e: React.MouseEvent) => e.preventDefault();
  const blockLabel = BLOCKS.find((b) => b.value === state.block)?.label ?? "Paragraphe";

  return (
    <div
      className="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-surface/40 shadow-2xl"
      style={{ height }}
    >
      <div
        role="toolbar"
        aria-label="Mise en forme"
        className="relative flex shrink-0 flex-wrap items-center gap-0.5 border-b border-border bg-background px-2 py-1.5"
        onMouseDown={(e) => {
          if (!(e.target as HTMLElement).closest("input")) keep(e);
        }}
      >
        <ToolButton size="sm" label="Annuler (Ctrl Z)" onClick={() => exec("undo")}>
          <Undo2 className="size-4" />
        </ToolButton>
        <ToolButton size="sm" label="Rétablir (Ctrl Maj Z)" onClick={() => exec("redo")}>
          <Redo2 className="size-4" />
        </ToolButton>
        <Divider />

        <div className="relative">
          <Tip label="Style du paragraphe">
            <button
              type="button"
              onClick={() => setMenu(menu === "block" ? null : "block")}
              className="inline-flex h-8 w-[118px] items-center justify-between gap-1 rounded-lg px-2 text-sm hover:bg-secondary/70"
            >
              <span className="truncate">{blockLabel}</span>
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </button>
          </Tip>
          <Popover open={menu === "block"} className="left-0 top-full mt-1 p-1">
            {BLOCKS.map((b) => (
              <button
                key={b.value}
                type="button"
                onClick={() => {
                  exec("formatBlock", `<${b.value}>`);
                  setMenu(null);
                }}
                className={cn(
                  "flex w-44 items-center rounded-lg px-3 py-1.5 text-left hover:bg-secondary/70",
                  b.cls,
                  state.block === b.value && "bg-secondary",
                )}
              >
                {b.label}
              </button>
            ))}
          </Popover>
        </div>

        <div className="relative">
          <Tip label="Taille du texte">
            <button
              type="button"
              onClick={() => setMenu(menu === "size" ? null : "size")}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-sm hover:bg-secondary/70"
            >
              Taille <ChevronDown className="size-3.5 text-muted-foreground" />
            </button>
          </Tip>
          <Popover open={menu === "size"} className="left-0 top-full mt-1 p-1">
            {SIZES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => {
                  exec("fontSize", s.value);
                  setMenu(null);
                }}
                className="flex w-36 items-center rounded-lg px-3 py-1.5 text-left text-sm hover:bg-secondary/70"
              >
                {s.label}
              </button>
            ))}
          </Popover>
        </div>
        <Divider />

        <ToolButton
          size="sm"
          label="Gras (Ctrl B)"
          active={state.bold}
          onClick={() => exec("bold")}
        >
          <BoldIcon className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Italique (Ctrl I)"
          active={state.italic}
          onClick={() => exec("italic")}
        >
          <ItalicIcon className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Souligné (Ctrl U)"
          active={state.underline}
          onClick={() => exec("underline")}
        >
          <UnderlineIcon className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Barré"
          active={state.strike}
          onClick={() => exec("strikeThrough")}
        >
          <StrikeIcon className="size-4" />
        </ToolButton>

        <div className="relative flex">
          <ToolButton
            size="sm"
            label="Couleur du texte"
            onClick={() => exec("foreColor", textColor)}
            className="rounded-r-none"
          >
            <TextColorIcon className="size-4" color={textColor} />
          </ToolButton>
          <button
            type="button"
            aria-label="Choisir la couleur du texte"
            onClick={() => setMenu(menu === "color" ? null : "color")}
            className="grid h-8 w-4 place-items-center rounded-r-lg text-muted-foreground hover:bg-secondary/70"
          >
            <ChevronDown className="size-3" />
          </button>
          <Popover open={menu === "color"} className="left-0 top-full mt-1">
            <p className="mb-2 text-[11px] font-medium text-muted-foreground">Couleur du texte</p>
            <ColorGrid
              value={textColor}
              onPick={(c) => {
                if (!c) return;
                setTextColor(c);
                exec("foreColor", c);
                setMenu(null);
              }}
            />
          </Popover>
        </div>

        <div className="relative flex">
          <ToolButton
            size="sm"
            label="Surligneur"
            onClick={() => exec("hiliteColor", highlight)}
            className="rounded-r-none"
          >
            <HighlightIcon className="size-4" color={highlight} />
          </ToolButton>
          <button
            type="button"
            aria-label="Choisir la couleur du surligneur"
            onClick={() => setMenu(menu === "highlight" ? null : "highlight")}
            className="grid h-8 w-4 place-items-center rounded-r-lg text-muted-foreground hover:bg-secondary/70"
          >
            <ChevronDown className="size-3" />
          </button>
          <Popover open={menu === "highlight"} className="left-0 top-full mt-1">
            <p className="mb-2 text-[11px] font-medium text-muted-foreground">Surligneur</p>
            <ColorGrid
              value={highlight}
              colors={HIGHLIGHTS}
              allowNone
              onPick={(c) => {
                if (c) setHighlight(c);
                exec("hiliteColor", c ?? "transparent");
                setMenu(null);
              }}
            />
          </Popover>
        </div>

        <ToolButton
          size="sm"
          label={
            painter
              ? "Pinceau actif : sélectionnez le texte à mettre en forme"
              : "Pinceau : reproduire la mise en forme"
          }
          active={!!painter}
          onClick={startPainter}
        >
          <PaintbrushIcon className="size-4" />
        </ToolButton>
        <Divider />

        <ToolButton
          size="sm"
          label="Liste à puces"
          active={state.ul}
          onClick={() => exec("insertUnorderedList")}
        >
          <BulletsIcon className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Liste numérotée"
          active={state.ol}
          onClick={() => exec("insertOrderedList")}
        >
          <NumbersIcon className="size-4" />
        </ToolButton>
        <ToolButton size="sm" label="Diminuer le retrait" onClick={() => exec("outdent")}>
          <IndentIcon className="size-4" out />
        </ToolButton>
        <ToolButton size="sm" label="Augmenter le retrait" onClick={() => exec("indent")}>
          <IndentIcon className="size-4" />
        </ToolButton>
        <Divider />

        {(["left", "center", "right", "justify"] as const).map((a) => (
          <ToolButton
            key={a}
            size="sm"
            label={
              {
                left: "Aligner à gauche",
                center: "Centrer",
                right: "Aligner à droite",
                justify: "Justifier",
              }[a]
            }
            active={state.align === a}
            onClick={() =>
              exec(
                {
                  left: "justifyLeft",
                  center: "justifyCenter",
                  right: "justifyRight",
                  justify: "justifyFull",
                }[a],
              )
            }
          >
            <AlignIcon className="size-4" to={a} />
          </ToolButton>
        ))}
        <Divider />
        <ToolButton size="sm" label="Effacer la mise en forme" onClick={() => exec("removeFormat")}>
          <ClearFormatIcon className="size-4" />
        </ToolButton>
      </div>

      <div
        className="scroll-x-bar min-h-0 flex-1 overflow-auto p-3 sm:p-8"
        onMouseDown={() => setMenu(null)}
        onMouseUp={applyPainter}
        onTouchEnd={applyPainter}
        onInput={onDirty}
      >
        {status === "loading" && (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Ouverture du document…
          </div>
        )}
        {status === "error" && (
          <p className="py-20 text-center text-sm text-muted-foreground">
            Ce document n'a pas pu être ouvert en modification.
          </p>
        )}
        <div
          ref={hostRef}
          className={cn(
            "rich-host mx-auto max-w-[820px] [&_section.docx]:!min-h-[60vh] [&_section.docx]:!w-full [&_section.docx]:!px-[8%] [&_section.docx]:!py-[7%]",
            "[&_section.docx]:rounded-md [&_section.docx]:bg-white [&_section.docx]:text-slate-900 [&_section.docx]:shadow-[0_1px_3px_rgba(15,23,42,0.12),0_12px_32px_-12px_rgba(15,23,42,0.25)]",
            "[&_article.rich-plain]:min-h-[60vh] [&_article.rich-plain]:rounded-md [&_article.rich-plain]:bg-white [&_article.rich-plain]:px-[8%] [&_article.rich-plain]:py-[7%] [&_article.rich-plain]:text-[15px] [&_article.rich-plain]:leading-relaxed [&_article.rich-plain]:text-slate-900 [&_article.rich-plain]:shadow-[0_1px_3px_rgba(15,23,42,0.12),0_12px_32px_-12px_rgba(15,23,42,0.25)]",
            "[&_h1]:mb-3 [&_h1]:text-3xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:mt-5 [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-xl [&_h3]:font-semibold [&_p]:mb-2",
            "[&_blockquote]:border-l-4 [&_blockquote]:border-slate-300 [&_blockquote]:pl-4 [&_blockquote]:italic [&_ol]:list-decimal [&_ol]:pl-7 [&_ul]:list-disc [&_ul]:pl-7",
            painter && "cursor-copy",
          )}
        />
      </div>
    </div>
  );
}
