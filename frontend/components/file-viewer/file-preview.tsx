// frontend/components/file-viewer/file-preview.tsx
// Aperçu d'un fichier selon son format : image, PDF, Word, Excel/CSV, PowerPoint,
// OpenDocument, ZIP, Markdown, texte et code, audio, vidéo. Les lecteurs lourds
// (PDF, Word, Excel, ZIP) ne se chargent qu'à l'ouverture d'un fichier qui en a besoin.

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Folder, Loader2 } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { extensionOf, TEXT_EXTENSIONS } from "@/lib/ai/file-support";
import { highlightLine } from "@/lib/ui/code-highlight";
import { countFiles, zipTree, type ZipNode } from "@/lib/files/zip-tree";
import { FileKindIcon, getFileKind } from "@/components/ai-assistant/file-type-icons";
import { MessageContent } from "@/components/ai-assistant/message-content";

export type PreviewKind =
  | "image"
  | "pdf"
  | "docx"
  | "sheet"
  | "slides"
  | "odt"
  | "zip"
  | "markdown"
  | "rtf"
  | "text"
  | "audio"
  | "video"
  | "none";

const BY_EXT: Record<string, PreviewKind> = {};
const add = (kind: PreviewKind, exts: string) => exts.split(" ").forEach((e) => (BY_EXT[e] = kind));
add("image", "png jpg jpeg gif webp svg bmp avif ico");
add("pdf", "pdf");
add("docx", "docx docm dotx dotm");
add("sheet", "xlsx xlsm xlsb xltx xls ods numbers csv tsv");
add("slides", "pptx pptm ppsx potx");
add("odt", "odt ott");
add("zip", "zip");
add("markdown", "md markdown mdx");
add("rtf", "rtf");
add("audio", "mp3 wav ogg oga m4a aac flac opus");
add("video", "mp4 webm mov m4v ogv");

export function previewKind(name: string): PreviewKind {
  const ext = extensionOf(name);
  return BY_EXT[ext] ?? (TEXT_EXTENSIONS.has(ext) ? "text" : "none");
}

/** Largeur de la feuille : page de document, contenu large (tableaux) ou média ajusté. */
export function layoutFor(kind: PreviewKind): "page" | "wide" | "media" {
  if (kind === "image" || kind === "video" || kind === "none" || kind === "audio") return "media";
  if (kind === "sheet" || kind === "zip") return "wide";
  return "page";
}

const LANG: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  py: "python",
  sql: "sql",
  sh: "bash",
  bash: "bash",
  json: "json",
  html: "html",
  css: "css",
  go: "go",
  rs: "rust",
  yml: "json",
  yaml: "json",
};

const MAX_TEXT = 2 * 1024 * 1024;
const MAX_ROWS = 1000;
const MAX_COLS = 60;

function Loading({ label = "Ouverture du fichier…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" /> {label}
    </div>
  );
}

function Failed({ name, message }: { name: string; message: string }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-20 text-center">
      <FileKindIcon kind={getFileKind(name)} name={name} size={56} />
      <p className="text-sm font-medium">{message}</p>
    </div>
  );
}

/** Feuille aux couleurs du thème, pour le texte rendu par le site (Markdown, OpenDocument…). */
const PAPER_THEMED =
  "rounded-md bg-background text-foreground shadow-[0_1px_3px_rgba(15,23,42,0.12),0_12px_32px_-12px_rgba(15,23,42,0.25)] ring-1 ring-border";

/** Feuille blanche des documents : même rendu en clair et en sombre, comme un vrai papier. */
const PAPER =
  "rounded-md bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12),0_12px_32px_-12px_rgba(15,23,42,0.25)] ring-1 ring-black/5";

export function FilePreview({
  name,
  blob,
  onOpenEntry,
  fitWidth,
  fitHeight,
}: {
  name: string;
  /** `null` : contenu indisponible (fichier de démo sans contenu, format inconnu). */
  blob: Blob | null;
  /** Un fichier choisi dans une archive ZIP s'ouvre à son tour. */
  onOpenEntry?: (name: string, blob: Blob) => void;
  /** Place disponible, pour ajuster une image à l'écran. */
  fitWidth: number;
  fitHeight: number;
}) {
  const kind = previewKind(name);
  if (!blob) return <Unavailable name={name} />;
  switch (kind) {
    case "image":
      return <ImagePreview blob={blob} name={name} fitWidth={fitWidth} fitHeight={fitHeight} />;
    case "pdf":
      return <PdfPreview blob={blob} name={name} />;
    case "docx":
      return <DocxPreview blob={blob} name={name} />;
    case "sheet":
      return <SheetPreview blob={blob} name={name} />;
    case "slides":
      return <SlidesPreview blob={blob} name={name} />;
    case "odt":
      return <OdtPreview blob={blob} name={name} />;
    case "zip":
      return <ZipPreview blob={blob} name={name} onOpenEntry={onOpenEntry} />;
    case "markdown":
      return <TextPreview blob={blob} name={name} markdown />;
    case "rtf":
      return <RtfPreview blob={blob} name={name} />;
    case "text":
      return <TextPreview blob={blob} name={name} />;
    case "audio":
      return <MediaPreview blob={blob} name={name} audio />;
    case "video":
      return <MediaPreview blob={blob} name={name} />;
    default:
      return <Unavailable name={name} />;
  }
}

function useObjectUrl(blob: Blob) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return url;
}

function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({
    loading: true,
  });
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (err) =>
        alive &&
        setState({ error: err instanceof Error ? err.message : String(err), loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

function Unavailable({ name }: { name: string }) {
  const ext = extensionOf(name).toUpperCase();
  return (
    <div className="flex w-[min(420px,calc(100vw-2rem))] flex-col items-center gap-4 rounded-2xl border border-border bg-background px-6 py-12 text-center shadow-xl">
      <FileKindIcon kind={getFileKind(name)} name={name} size={72} />
      <div className="space-y-1">
        <p className="break-all text-sm font-semibold">{name}</p>
        <p className="text-xs text-muted-foreground">
          Pas d'aperçu pour le format {ext || "inconnu"}. Vous pouvez quand même l'annoter ou le
          télécharger.
        </p>
      </div>
    </div>
  );
}

function ImagePreview({
  blob,
  name,
  fitWidth,
  fitHeight,
}: {
  blob: Blob;
  name: string;
  fitWidth: number;
  fitHeight: number;
}) {
  const url = useObjectUrl(blob);
  return (
    <img
      src={url}
      alt={name}
      draggable={false}
      className="block select-none rounded-md bg-[repeating-conic-gradient(#e2e8f0_0_25%,#fff_0_50%)] bg-[length:16px_16px] shadow-2xl"
      style={{ maxWidth: fitWidth, maxHeight: fitHeight }}
    />
  );
}

function MediaPreview({ blob, name, audio }: { blob: Blob; name: string; audio?: boolean }) {
  const url = useObjectUrl(blob);
  if (audio) {
    return (
      <div className="flex w-[min(480px,calc(100vw-2rem))] flex-col items-center gap-5 rounded-2xl border border-border bg-background px-6 py-10 shadow-xl">
        <FileKindIcon kind="audio" name={name} size={64} />
        <p className="max-w-full break-all text-sm font-medium">{name}</p>
        <audio src={url} controls className="w-full" />
      </div>
    );
  }
  return (
    <video
      src={url}
      controls
      playsInline
      className="block max-h-[calc(100dvh-10rem)] max-w-[calc(100vw-2rem)] rounded-lg bg-black shadow-2xl"
    />
  );
}

function PdfPreview({ blob, name }: { blob: Blob; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ pages: number; error?: string; done: boolean }>({
    pages: 0,
    done: false,
  });

  useEffect(() => {
    let cancelled = false;
    const host = ref.current;
    if (!host) return;
    host.replaceChildren();
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) })
        .promise;
      if (cancelled) return;
      setState({ pages: doc.numPages, done: false });
      const width = host.clientWidth || 800;
      for (let n = 1; n <= Math.min(doc.numPages, 200); n++) {
        if (cancelled) return;
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const ratio = Math.min(3, (window.devicePixelRatio || 1) * 2);
        const viewport = page.getViewport({ scale: (width / base.width) * ratio });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.className = cn("block h-auto w-full", PAPER);
        canvas.setAttribute("aria-label", `Page ${n}`);
        host.appendChild(canvas);
        await page.render({ canvas, viewport }).promise;
      }
      if (!cancelled) setState((s) => ({ ...s, done: true }));
    })().catch((err) => {
      if (!cancelled) setState({ pages: 0, done: true, error: String(err?.message ?? err) });
    });
    return () => {
      cancelled = true;
    };
  }, [blob]);

  if (state.error) return <Failed name={name} message="Ce PDF n'a pas pu être lu." />;
  return (
    <div>
      {!state.pages && <Loading />}
      <div ref={ref} className="flex flex-col gap-5" />
    </div>
  );
}

function DocxPreview({ blob, name }: { blob: Blob; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let cancelled = false;
    setStatus("loading");
    host.replaceChildren();
    import("docx-preview")
      .then(({ renderAsync }) =>
        renderAsync(blob, host, undefined, {
          className: "docx",
          inWrapper: false,
          ignoreWidth: true,
          ignoreHeight: true,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          useBase64URL: true,
        }),
      )
      .then(() => !cancelled && setStatus("ready"))
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
    };
  }, [blob]);

  if (status === "error")
    return <Failed name={name} message="Ce document Word n'a pas pu être lu." />;
  return (
    <div>
      {status === "loading" && <Loading />}
      <div
        ref={ref}
        className={cn(
          "docx-viewer flex flex-col gap-5 [&_section.docx]:!min-h-[60vh] [&_section.docx]:!w-full [&_section.docx]:!px-[8%] [&_section.docx]:!py-[7%]",
          "[&_section.docx]:rounded-md [&_section.docx]:bg-white [&_section.docx]:text-slate-900 [&_section.docx]:shadow-[0_1px_3px_rgba(15,23,42,0.12),0_12px_32px_-12px_rgba(15,23,42,0.25)]",
        )}
      />
    </div>
  );
}

type Sheet = { name: string; rows: string[][]; truncated: boolean };

function SheetPreview({ blob, name }: { blob: Blob; name: string }) {
  const { data, error, loading } = useAsync(async (): Promise<Sheet[]> => {
    const XLSX = await import("xlsx");
    const ext = extensionOf(name);
    const wb =
      ext === "csv" || ext === "tsv"
        ? XLSX.read(await blob.text(), { type: "string", FS: ext === "tsv" ? "\t" : undefined })
        : XLSX.read(await blob.arrayBuffer(), { type: "array" });
    return wb.SheetNames.map((sheetName) => {
      const all = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName]!, {
        header: 1,
        raw: false,
        defval: "",
      });
      const rows = all
        .slice(0, MAX_ROWS)
        .map((r) => r.slice(0, MAX_COLS).map((c) => String(c ?? "")));
      return {
        name: sheetName,
        rows,
        truncated: all.length > MAX_ROWS || all.some((r) => r.length > MAX_COLS),
      };
    });
  }, [blob, name]);
  const [active, setActive] = useState(0);

  if (loading) return <Loading />;
  if (error || !data?.length)
    return <Failed name={name} message="Ce tableur n'a pas pu être lu." />;
  const sheet = data[Math.min(active, data.length - 1)]!;
  const cols = Math.max(1, ...sheet.rows.map((r) => r.length));
  const letter = (i: number) => {
    let s = "";
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
      s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };

  return (
    <div className="overflow-clip rounded-lg border border-slate-200 bg-white text-slate-900 shadow-2xl">
      <table className="border-separate border-spacing-0 text-[13px]">
        <thead className="sticky top-0 z-[2]">
          <tr>
            <th className="sticky left-0 z-10 w-10 border-b border-r border-slate-200 bg-slate-100" />
            {Array.from({ length: cols }, (_, i) => (
              <th
                key={i}
                className="min-w-[96px] border-b border-r border-slate-200 bg-slate-100 px-2 py-1 text-center text-[11px] font-medium text-slate-500"
              >
                {letter(i)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((row, ri) => (
            <tr key={ri} className={cn(ri === 0 && "font-semibold")}>
              <td className="sticky left-0 z-[1] border-b border-r border-slate-200 bg-slate-50 px-2 py-1 text-right text-[11px] tabular-nums text-slate-500">
                {ri + 1}
              </td>
              {Array.from({ length: cols }, (_, ci) => {
                const v = row[ci] ?? "";
                const numeric =
                  v !== "" && !Number.isNaN(Number(v.replace(/\s/g, "").replace(",", ".")));
                return (
                  <td
                    key={ci}
                    className={cn(
                      "max-w-[320px] truncate whitespace-nowrap border-b border-r border-slate-200 px-2 py-1",
                      numeric && "text-right tabular-nums",
                    )}
                  >
                    {v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {(data.length > 1 || sheet.truncated) && (
        <div className="flex items-center gap-1 border-t border-slate-200 bg-slate-50 px-2 py-1.5">
          {data.length > 1 &&
            data.map((s, i) => (
              <button
                key={s.name}
                type="button"
                onClick={() => setActive(i)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                  i === active
                    ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                    : "text-slate-500 hover:text-slate-900",
                )}
              >
                {s.name}
              </button>
            ))}
          {sheet.truncated && (
            <span className="ml-auto text-[11px] text-slate-500">
              Aperçu limité à {MAX_ROWS} lignes et {MAX_COLS} colonnes
            </span>
          )}
        </div>
      )}
    </div>
  );
}

type SlideItem =
  | {
      kind: "text";
      x: number;
      y: number;
      w: number;
      h: number;
      paras: { runs: { t: string; sz: number; b: boolean; color?: string }[]; align?: string }[];
    }
  | { kind: "image"; x: number; y: number; w: number; h: number; url: string };

const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function SlidesPreview({ blob, name }: { blob: Blob; name: string }) {
  const { data, error, loading } = useAsync(async () => {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(blob);
    const parser = new DOMParser();
    const pres = zip.file("ppt/presentation.xml");
    let cx = 12192000;
    let cy = 6858000;
    if (pres) {
      const size = parser
        .parseFromString(await pres.async("text"), "application/xml")
        .getElementsByTagNameNS(P, "sldSz")[0];
      if (size) {
        cx = Number(size.getAttribute("cx")) || cx;
        cy = Number(size.getAttribute("cy")) || cy;
      }
    }
    const files = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
    const slides: SlideItem[][] = [];
    for (const path of files) {
      const xml = parser.parseFromString(await zip.file(path)!.async("text"), "application/xml");
      const relsFile = zip.file(path.replace("slides/", "slides/_rels/") + ".rels");
      const rels = new Map<string, string>();
      if (relsFile) {
        const rx = parser.parseFromString(await relsFile.async("text"), "application/xml");
        for (const rel of Array.from(rx.getElementsByTagName("Relationship"))) {
          rels.set(rel.getAttribute("Id") ?? "", rel.getAttribute("Target") ?? "");
        }
      }
      const items: SlideItem[] = [];
      const frame = (el: Element) => {
        const off = el.getElementsByTagNameNS(A, "off")[0];
        const ext = el.getElementsByTagNameNS(A, "ext")[0];
        return {
          x: Number(off?.getAttribute("x") ?? 0),
          y: Number(off?.getAttribute("y") ?? 0),
          w: Number(ext?.getAttribute("cx") ?? cx),
          h: Number(ext?.getAttribute("cy") ?? 0),
        };
      };
      for (const sp of Array.from(xml.getElementsByTagNameNS(P, "sp"))) {
        const paras = Array.from(sp.getElementsByTagNameNS(A, "p")).map((p) => ({
          align: p.getElementsByTagNameNS(A, "pPr")[0]?.getAttribute("algn") ?? undefined,
          runs: Array.from(p.getElementsByTagNameNS(A, "r")).map((r) => {
            const rPr = r.getElementsByTagNameNS(A, "rPr")[0];
            const clr = rPr?.getElementsByTagNameNS(A, "srgbClr")[0]?.getAttribute("val");
            return {
              t: r.getElementsByTagNameNS(A, "t")[0]?.textContent ?? "",
              sz: Number(rPr?.getAttribute("sz") ?? 1800),
              b: rPr?.getAttribute("b") === "1",
              color: clr ? `#${clr}` : undefined,
            };
          }),
        }));
        if (paras.some((p) => p.runs.some((r) => r.t.trim())))
          items.push({ kind: "text", ...frame(sp), paras });
      }
      for (const pic of Array.from(xml.getElementsByTagNameNS(P, "pic"))) {
        const id = pic.getElementsByTagNameNS(A, "blip")[0]?.getAttributeNS(R, "embed");
        const target = id ? rels.get(id) : undefined;
        if (!target) continue;
        const media = zip.file(new URL(target, "http://x/ppt/slides/").pathname.slice(1));
        if (!media) continue;
        items.push({
          kind: "image",
          ...frame(pic),
          url: URL.createObjectURL(await media.async("blob")),
        });
      }
      slides.push(items);
    }
    return { cx, cy, slides };
  }, [blob]);

  if (loading) return <Loading />;
  if (error || !data)
    return <Failed name={name} message="Cette présentation n'a pas pu être lue." />;
  if (!data.slides.length) return <Failed name={name} message="Aucune diapositive trouvée." />;
  const { cx, cy } = data;
  const widthPt = cx / 12700;
  const pct = (v: number, total: number) => `${(v / total) * 100}%`;

  return (
    <div className="flex flex-col gap-6">
      {data.slides.map((items, i) => (
        <figure key={i} className="space-y-1.5">
          <div
            className={cn("relative w-full overflow-hidden [container-type:inline-size]", PAPER)}
            style={{ aspectRatio: `${cx} / ${cy}` }}
          >
            {items.map((it, j) =>
              it.kind === "image" ? (
                <img
                  key={j}
                  src={it.url}
                  alt=""
                  className="absolute object-contain"
                  style={{
                    left: pct(it.x, cx),
                    top: pct(it.y, cy),
                    width: pct(it.w, cx),
                    height: pct(it.h, cy),
                  }}
                />
              ) : (
                <div
                  key={j}
                  className="absolute leading-tight"
                  style={{ left: pct(it.x, cx), top: pct(it.y, cy), width: pct(it.w, cx) }}
                >
                  {it.paras.map((p, k) => (
                    <p
                      key={k}
                      className="mb-[0.4em]"
                      style={{
                        textAlign:
                          p.align === "ctr" ? "center" : p.align === "r" ? "right" : "left",
                      }}
                    >
                      {p.runs.map((r, m) => (
                        <span
                          key={m}
                          style={{
                            fontSize: `${(r.sz / 100 / widthPt) * 100}cqw`,
                            fontWeight: r.b ? 700 : 400,
                            color: r.color,
                          }}
                        >
                          {r.t}
                        </span>
                      ))}
                    </p>
                  ))}
                </div>
              ),
            )}
          </div>
          <figcaption className="text-center text-[11px] tabular-nums text-muted-foreground">
            Diapositive {i + 1} / {data.slides.length}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function OdtPreview({ blob, name }: { blob: Blob; name: string }) {
  const { data, error, loading } = useAsync(async () => {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(blob);
    const xml = await zip.file("content.xml")?.async("text");
    if (!xml) throw new Error("content.xml manquant");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const out: { heading: boolean; text: string }[] = [];
    const walk = (el: Element) => {
      for (const child of Array.from(el.children)) {
        if (child.localName === "h" || child.localName === "p") {
          out.push({ heading: child.localName === "h", text: child.textContent ?? "" });
        } else walk(child);
      }
    };
    walk(doc.documentElement);
    return out;
  }, [blob]);
  if (loading) return <Loading />;
  if (error || !data) return <Failed name={name} message="Ce document n'a pas pu être lu." />;
  return (
    <article className={cn("px-[8%] py-[7%] text-[15px] leading-relaxed", PAPER_THEMED)}>
      {data.map((p, i) =>
        p.heading ? (
          <h2 key={i} className="mb-2 mt-5 text-xl font-semibold first:mt-0">
            {p.text}
          </h2>
        ) : (
          <p key={i} className="mb-3 min-h-[1em]">
            {p.text}
          </p>
        ),
      )}
    </article>
  );
}

function RtfPreview({ blob, name }: { blob: Blob; name: string }) {
  const { data, error, loading } = useAsync(async () => {
    const raw = await blob.text();
    return raw
      .replace(/\\par[d]?/g, "\n")
      .replace(/\{\\\*[^{}]*\}/g, "")
      .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\[a-z]+-?\d* ?/gi, "")
      .replace(/[{}]/g, "")
      .trim();
  }, [blob]);
  if (loading) return <Loading />;
  if (error) return <Failed name={name} message="Ce document n'a pas pu être lu." />;
  return (
    <article
      className={cn(
        "whitespace-pre-wrap px-[8%] py-[7%] text-[15px] leading-relaxed",
        PAPER_THEMED,
      )}
    >
      {data}
    </article>
  );
}

function TextPreview({ blob, name, markdown }: { blob: Blob; name: string; markdown?: boolean }) {
  const { data, error, loading } = useAsync(async () => {
    const truncated = blob.size > MAX_TEXT;
    const text = await (truncated ? blob.slice(0, MAX_TEXT) : blob).text();
    return { text, truncated };
  }, [blob]);
  const lines = useMemo(() => (data?.text ?? "").replace(/\n$/, "").split("\n"), [data]);

  if (loading) return <Loading />;
  if (error || !data) return <Failed name={name} message="Ce fichier n'a pas pu être lu." />;

  if (markdown) {
    return (
      <article className={cn("px-[8%] py-[7%]", PAPER_THEMED)}>
        <MessageContent text={data.text} className="text-[15px] leading-relaxed" />
      </article>
    );
  }

  const lang = LANG[extensionOf(name)] ?? "text";
  const isCode = lang !== "text";
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background text-foreground shadow-2xl">
      <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.7]">
        <tbody>
          {lines.map((line, i) => (
            <tr key={i} className="align-top">
              <td className="w-px select-none bg-surface/60 py-px pl-4 pr-3 text-right tabular-nums text-muted-foreground/60">
                {i + 1}
              </td>
              <td
                className={cn(
                  "py-px pl-3 pr-6",
                  isCode ? "whitespace-pre" : "whitespace-pre-wrap break-words",
                )}
              >
                {isCode
                  ? highlightLine(line, lang).map((t, j) => (
                      <span key={j} className={t.cls || undefined}>
                        {t.text}
                      </span>
                    ))
                  : line || " "}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.truncated && (
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
          Aperçu limité aux 2 premiers Mo.
        </p>
      )}
    </div>
  );
}

type ZipEntry = { path: string; dir: boolean; size: number; open: () => Promise<Blob> };

function ZipPreview({
  blob,
  name,
  onOpenEntry,
}: {
  blob: Blob;
  name: string;
  onOpenEntry?: (name: string, blob: Blob) => void;
}) {
  const { data, error, loading } = useAsync(async (): Promise<ZipEntry[]> => {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(blob);
    return Object.values(zip.files)
      .filter((f) => !f.name.startsWith("__MACOSX/"))
      .map((f) => ({
        path: f.name,
        dir: f.dir,
        size:
          (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0,
        open: () => f.async("blob"),
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [blob]);
  const [opening, setOpening] = useState<string | null>(null);

  if (loading) return <Loading label="Lecture de l'archive…" />;
  if (error || !data) return <Failed name={name} message="Cette archive n'a pas pu être lue." />;
  const files = data.filter((e) => !e.dir);
  const total = files.reduce((s, e) => s + e.size, 0);
  const fmt = (b: number) =>
    b < 1024
      ? `${b} o`
      : b < 1024 * 1024
        ? `${Math.round(b / 1024)} Ko`
        : `${(b / 1024 / 1024).toFixed(1)} Mo`;

  const tree = zipTree(data);
  // Un seul dossier à la racine : inutile de le faire ouvrir à la main.
  const openRoot = tree.length === 1;

  const render = (nodes: ZipNode<ZipEntry>[], depth: number) => (
    <ul className="divide-y divide-border">
      {nodes.map((node) => {
        // Les fichiers s'alignent sur l'icône des dossiers, après le chevron.
        const indent = { paddingLeft: 16 + depth * 20 + (node.file ? 24 : 0) };
        const entry = node.file;
        if (!entry) {
          const count = countFiles(node);
          return (
            <li key={node.path}>
              <details open={openRoot && depth === 0}>
                <summary
                  className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-2 text-sm transition-colors hover:bg-secondary/50 [&::-webkit-details-marker]:hidden"
                  style={indent}
                >
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform [details[open]>summary>&]:rotate-90" />
                  <Folder className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {count} fichier{count > 1 ? "s" : ""}
                  </span>
                </summary>
                <div className="border-t border-border">{render(node.children, depth + 1)}</div>
              </details>
            </li>
          );
        }
        return (
          <li key={node.path}>
            <button
              type="button"
              disabled={!onOpenEntry || opening !== null}
              onClick={async () => {
                setOpening(node.path);
                try {
                  onOpenEntry?.(node.name, await entry.open());
                } finally {
                  setOpening(null);
                }
              }}
              className="group flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm transition-colors hover:bg-secondary/50 disabled:cursor-default"
              style={indent}
            >
              <FileKindIcon
                kind={getFileKind(node.name)}
                name={node.name}
                size={20}
                className="shrink-0"
              />
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {fmt(entry.size)}
              </span>
              {opening === node.path ? (
                <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
              ) : (
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="w-[min(720px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <FileKindIcon kind="zip" name={name} size={32} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="text-xs text-muted-foreground">
            {files.length} fichier{files.length > 1 ? "s" : ""} · {fmt(total)} une fois extrait
          </p>
        </div>
      </div>
      {render(tree, 0)}
    </div>
  );
}
