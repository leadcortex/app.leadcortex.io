// frontend/components/file-viewer/sheet-editor.tsx
// Modification d'un tableur (CSV, TSV, Excel, OpenDocument) : cellules modifiables,
// barre de formule, lignes et colonnes à insérer ou supprimer, onglets.
// L'enregistrement garde le format d'origine.

"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Loader2, Redo2, Undo2 } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { extensionOf } from "@/lib/ai/file-support";
import { ColAddIcon, ColRemoveIcon, RowAddIcon, RowRemoveIcon } from "./tool-icons";
import { Divider, ToolButton } from "./viewer-ui";
import type { UndoSink } from "./use-undo-sink";

type Sheet = { name: string; rows: string[][] };
type Pos = { r: number; c: number };

/** Hauteur de l'en-tête des lettres, et lignes gardées autour de la zone visible. */
const HEAD_H = 26;
const OVERSCAN = 12;

const letter = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

const isNumber = (v: string) =>
  v.trim() !== "" && !Number.isNaN(Number(v.replace(/\s/g, "").replace(",", ".")));

async function read(blob: Blob, name: string): Promise<Sheet[]> {
  const XLSX = await import("xlsx");
  const ext = extensionOf(name);
  const wb =
    ext === "csv" || ext === "tsv"
      ? XLSX.read(await blob.text(), {
          type: "string",
          FS: ext === "tsv" ? "\t" : undefined,
          raw: true,
        })
      : XLSX.read(await blob.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map((sheetName) => ({
    name: sheetName,
    rows: XLSX.utils
      .sheet_to_json<unknown[]>(wb.Sheets[sheetName]!, { header: 1, raw: false, defval: "" })
      .map((r) => r.map((c) => String(c ?? ""))),
  }));
}

async function write(sheets: Sheet[], name: string): Promise<Blob> {
  const XLSX = await import("xlsx");
  const ext = extensionOf(name);
  const toCells = (rows: string[][]) =>
    rows.map((r) =>
      r.map((v) => (isNumber(v) ? Number(v.replace(/\s/g, "").replace(",", ".")) : v)),
    );
  if (ext === "csv" || ext === "tsv") {
    const ws = XLSX.utils.aoa_to_sheet(sheets[0]?.rows ?? []);
    return new Blob([XLSX.utils.sheet_to_csv(ws, { FS: ext === "tsv" ? "\t" : "," })], {
      type: ext === "tsv" ? "text/tab-separated-values" : "text/csv",
    });
  }
  const wb = XLSX.utils.book_new();
  sheets.forEach((s) =>
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(toCells(s.rows)), s.name),
  );
  const bookType = ext === "ods" ? "ods" : ext === "xls" ? "biff8" : "xlsx";
  const out = XLSX.write(wb, { type: "array", bookType }) as ArrayBuffer;
  return new Blob([out], {
    type:
      bookType === "ods"
        ? "application/vnd.oasis.opendocument.spreadsheet"
        : bookType === "biff8"
          ? "application/vnd.ms-excel"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function SheetEditor({
  blob,
  name,
  height,
  exportRef,
  onDirty,
  sink,
}: {
  blob: Blob;
  name: string;
  height: number;
  exportRef: React.MutableRefObject<(() => Promise<Blob>) | null>;
  onDirty: () => void;
  sink: UndoSink;
}) {
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(0);
  const [sel, setSel] = useState<Pos>({ r: 0, c: 0 });
  const [editing, setEditing] = useState<{ value: string; inFormula: boolean } | null>(null);
  const history = useRef<{ past: Sheet[][]; future: Sheet[][] }>({ past: [], future: [] });
  const [, bump] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const sheetsRef = useRef<Sheet[] | null>(null);
  sheetsRef.current = sheets;
  const keyRef = useRef<((e: React.KeyboardEvent) => void) | null>(null);

  // Seules les lignes visibles sont dessinées : un gros fichier reste fluide.
  const [first, setFirst] = useState(0);
  const [rowH, setRowH] = useState(33);
  useLayoutEffect(() => {
    const h = gridRef.current?.querySelector<HTMLElement>("tr[data-row]")?.offsetHeight;
    if (h && h !== rowH) setRowH(h);
  }, [rowH, sheets, active]);
  useEffect(() => {
    const g = gridRef.current;
    if (!g) return;
    const top = sel.r * rowH;
    if (top < g.scrollTop) g.scrollTop = top;
    else if (top + rowH + HEAD_H > g.scrollTop + g.clientHeight)
      g.scrollTop = top + rowH + HEAD_H - g.clientHeight;
  }, [sel.r, rowH]);
  useEffect(() => {
    if (gridRef.current) gridRef.current.scrollTop = 0;
    setFirst(0);
  }, [active]);

  // Largeurs fixes, sinon les colonnes bougent quand les lignes visibles changent.
  const activeRows = sheets?.[Math.min(active, sheets.length - 1)]?.rows;
  const widths = useMemo(() => {
    const sample = activeRows?.slice(0, 300) ?? [];
    const count = Math.max(1, ...(activeRows ?? []).map((r) => r.length)) + 1;
    return Array.from({ length: count }, (_, c) => {
      const longest = sample.reduce((max, r) => Math.max(max, r[c]?.length ?? 0), 0);
      return Math.min(320, Math.max(110, longest * 8 + 24));
    });
  }, [activeRows]);

  useEffect(() => {
    let alive = true;
    read(blob, name).then(
      (s) => alive && setSheets(s.length ? s : [{ name: "Feuille 1", rows: [[""]] }]),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, [blob, name]);

  const commit = useCallback(
    (next: Sheet[]) => {
      if (sheetsRef.current) history.current.past.push(sheetsRef.current);
      history.current.future = [];
      setSheets(next);
      onDirty();
      sink.record();
      bump((n) => n + 1);
    },
    [onDirty, sink],
  );

  useEffect(() => {
    sink.bind({
      undo: () => {
        const prev = history.current.past.pop();
        if (!prev || !sheetsRef.current) return;
        history.current.future.push(sheetsRef.current);
        setSheets(prev);
        setEditing(null);
        bump((n) => n + 1);
      },
      redo: () => {
        const next = history.current.future.pop();
        if (!next || !sheetsRef.current) return;
        history.current.past.push(sheetsRef.current);
        setSheets(next);
        bump((n) => n + 1);
      },
      key: (e) => keyRef.current?.(e),
    });
    sink.focus();
    exportRef.current = async () => write(sheetsRef.current ?? [], name);
    return () => {
      sink.bind(null);
      exportRef.current = null;
    };
  }, [sink, exportRef, name]);

  if (error)
    return (
      <p className="py-20 text-center text-sm text-muted-foreground">
        Ce tableur n'a pas pu être ouvert.
      </p>
    );
  if (!sheets)
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Ouverture du tableur…
      </div>
    );

  const sheet = sheets[Math.min(active, sheets.length - 1)]!;
  const rows = Math.max(sheet.rows.length, 1);
  const cols = Math.max(1, ...sheet.rows.map((r) => r.length));
  const value = (p: Pos) => sheet.rows[p.r]?.[p.c] ?? "";
  const total = rows + 1;
  const start = Math.max(0, Math.min(first - OVERSCAN, total - 1));
  const end = Math.min(total, first + Math.ceil(height / rowH) + OVERSCAN);

  const update = (fn: (rows: string[][]) => string[][]) => {
    const copy = sheet.rows.map((r) => [...r]);
    commit(sheets.map((s, i) => (i === active ? { ...s, rows: fn(copy) } : s)));
  };

  const setCell = (p: Pos, v: string) => {
    if (value(p) === v) return;
    update((r) => {
      while (r.length <= p.r) r.push([]);
      const row = r[p.r]!;
      while (row.length <= p.c) row.push("");
      row[p.c] = v;
      return r;
    });
  };

  const move = (dr: number, dc: number) => {
    setSel((s) => ({
      r: Math.max(0, Math.min(rows, s.r + dr)),
      c: Math.max(0, Math.min(cols, s.c + dc)),
    }));
  };

  const finish = (save: boolean, dr = 0, dc = 0) => {
    if (save && editing) setCell(sel, editing.value);
    setEditing(null);
    move(dr, dc);
    requestAnimationFrame(() => sink.focus());
  };

  const onGridKey = (e: React.KeyboardEvent) => {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod) return;
    const keys: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      Tab: [0, e.shiftKey ? -1 : 1],
      Enter: [1, 0],
    };
    if (e.key === "F2") {
      e.preventDefault();
      setEditing({ value: value(sel), inFormula: false });
    } else if (keys[e.key]) {
      e.preventDefault();
      move(...keys[e.key]!);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      setCell(sel, "");
    } else if (e.key.length === 1) {
      e.preventDefault();
      setEditing({ value: e.key, inFormula: false });
    }
  };

  keyRef.current = onGridKey;

  const cellInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      finish(true, e.shiftKey ? -1 : 1, 0);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finish(true, 0, e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    }
  };

  return (
    <div
      className="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
      style={{ height }}
    >
      <div
        role="toolbar"
        aria-label="Tableur"
        className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-border px-2 py-1.5"
      >
        <ToolButton
          size="sm"
          label="Annuler (Ctrl Z)"
          onClick={sink.undo}
          disabled={!history.current.past.length}
        >
          <Undo2 className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Rétablir (Ctrl Maj Z)"
          onClick={sink.redo}
          disabled={!history.current.future.length}
        >
          <Redo2 className="size-4" />
        </ToolButton>
        <Divider />
        <ToolButton
          size="sm"
          label="Insérer une ligne dessous"
          onClick={() => update((r) => (r.splice(sel.r + 1, 0, Array(cols).fill("")), r))}
        >
          <RowAddIcon className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Insérer une colonne à droite"
          onClick={() => update((r) => r.map((row) => (row.splice(sel.c + 1, 0, ""), row)))}
        >
          <ColAddIcon className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Supprimer la ligne"
          disabled={rows <= 1}
          onClick={() => update((r) => (r.splice(sel.r, 1), r))}
        >
          <RowRemoveIcon className="size-4" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Supprimer la colonne"
          disabled={cols <= 1}
          onClick={() => update((r) => r.map((row) => (row.splice(sel.c, 1), row)))}
        >
          <ColRemoveIcon className="size-4" />
        </ToolButton>
        <Divider />
        <span className="grid h-8 w-14 shrink-0 place-items-center rounded-md border border-border bg-surface/50 font-mono text-xs tabular-nums">
          {letter(sel.c)}
          {sel.r + 1}
        </span>
        <input
          aria-label="Contenu de la cellule"
          value={editing ? editing.value : value(sel)}
          onFocus={() => !editing && setEditing({ value: value(sel), inFormula: true })}
          onChange={(e) => setEditing({ value: e.target.value, inFormula: true })}
          onKeyDown={cellInputKey}
          onBlur={() => editing?.inFormula && finish(true)}
          className="h-8 min-w-[10rem] flex-1 rounded-md border border-border bg-background px-2 text-sm outline-none focus:border-primary"
        />
      </div>

      <div
        ref={gridRef}
        onScroll={(e) => setFirst(Math.floor(e.currentTarget.scrollTop / rowH))}
        onMouseUp={() => !editing && sink.focus()}
        className="scroll-x-bar min-h-0 flex-1 overflow-auto outline-none"
      >
        <table
          className="table-fixed border-separate border-spacing-0 text-[13px]"
          style={{ width: 44 + widths.reduce((sum, w) => sum + w, 0) }}
        >
          <colgroup>
            <col style={{ width: 44 }} />
            {widths.map((w, c) => (
              <col key={c} style={{ width: w }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 z-10 border-b border-r border-border bg-surface" />
              {Array.from({ length: cols + 1 }, (_, c) => (
                <th
                  key={c}
                  className={cn(
                    "border-b border-r border-border bg-surface px-2 py-1 text-center text-[11px] font-medium text-muted-foreground",
                    c === sel.c &&
                      "bg-[color-mix(in_oklab,var(--primary)_16%,var(--surface))] text-foreground",
                  )}
                >
                  {letter(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {start > 0 && <tr aria-hidden style={{ height: start * rowH }} />}
            {Array.from({ length: end - start }, (_, i) => start + i).map((r) => (
              <tr key={r} data-row>
                <td
                  className={cn(
                    "sticky left-0 z-[1] border-b border-r border-border bg-surface px-2 py-1 text-right text-[11px] tabular-nums text-muted-foreground",
                    r === sel.r &&
                      "bg-[color-mix(in_oklab,var(--primary)_16%,var(--surface))] text-foreground",
                  )}
                >
                  {r + 1}
                </td>
                {Array.from({ length: cols + 1 }, (_, c) => {
                  const selected = sel.r === r && sel.c === c;
                  const v = sheet.rows[r]?.[c] ?? "";
                  return (
                    <td
                      key={c}
                      onMouseDown={() => {
                        if (editing && !selected) finish(true);
                        setSel({ r, c });
                      }}
                      onDoubleClick={() => setEditing({ value: v, inFormula: false })}
                      className={cn(
                        "relative h-8 truncate whitespace-nowrap border-b border-r border-border px-2 py-1",
                        isNumber(v) && "text-right tabular-nums",
                        r === 0 && "font-semibold",
                        selected && "outline outline-2 -outline-offset-2 outline-primary",
                      )}
                    >
                      {selected && editing && !editing.inFormula ? (
                        <input
                          autoFocus
                          value={editing.value}
                          onChange={(e) => setEditing({ value: e.target.value, inFormula: false })}
                          onKeyDown={cellInputKey}
                          onBlur={() => finish(true)}
                          className="absolute inset-0 w-full bg-background px-2 text-[13px] outline outline-2 -outline-offset-2 outline-primary"
                        />
                      ) : (
                        v
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            {end < total && <tr aria-hidden style={{ height: (total - end) * rowH }} />}
          </tbody>
        </table>
      </div>

      {sheets.length > 1 && (
        <div className="flex shrink-0 items-center gap-1 border-t border-border bg-surface/50 px-2 py-1.5">
          {sheets.map((s, i) => (
            <button
              key={s.name}
              type="button"
              onClick={() => {
                setActive(i);
                setSel({ r: 0, c: 0 });
              }}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                i === active
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
