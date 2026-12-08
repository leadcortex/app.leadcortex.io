// frontend/components/people/lead-sheet-dialog.tsx
// Tableur des prospects : modale presque plein écran (même coque que la visionneuse de
// fichiers), un onglet « Tous les prospects » et une feuille par liste, découpée en pages
// par une ligne fixe. Chaque cellule s'enregistre à la sortie ; le tri et le glisser-déposer
// s'annulent aussi : Ctrl+Z passe par l'annulation native (use-undo-sink).

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import {
  ListOrdered,
  Download,
  FileSpreadsheet,
  GripVertical,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  X,
} from "@/components/icons";
import { Divider, HIGHLIGHTS, ToolButton } from "@/components/file-viewer/viewer-ui";
import { useUndoSink } from "@/components/file-viewer/use-undo-sink";
import { useAppStore } from "@/lib/state/store";
import { useTheme } from "@/lib/core/theme";
import { cn } from "@/lib/core/utils";
import { csvFileName, downloadCsv, leadsToCsv } from "@/lib/people/csv";
import { errorMessage, serverReorderLeads } from "@/lib/people/lead-sync";
import {
  addPage,
  compareLeads,
  moveLead,
  moveLeadBefore,
  SORT_LABELS,
  sortPages,
  type ListPage,
  type SortKey,
} from "@/lib/people/list-layout";
import { stageLabels } from "@/lib/people/preferences";
import { leadListActions, useLeadLists } from "@/lib/people/use-lead-lists";
import type { Lead } from "@/lib/data/mock-data";

type Key = "name" | "title" | "company" | "email" | "phone" | "stage" | "score" | "tags";
/** Ordre d'un onglet : ids (« Tous ») ou pages (liste). */
type Order = string[] | ListPage[];
type Change =
  | { kind: "cell"; id: string; before: Partial<Lead>; after: Partial<Lead> }
  | { kind: "order"; listId: string | null; before: Order; after: Order };
type Item =
  | { kind: "sep"; page: number; name: string; count: number }
  | { kind: "lead"; lead: Lead; r: number };

const ALL = "all";
const ALL_NAME = "Tous les prospects";
const ROW_H = 36;
const HEAD_H = 32;
const GRIP_W = 40;
const OVERSCAN = 12;
const DRAG_TYPE = "application/x-sonavit-lead";

const COLUMNS: { key: Key; label: string; width: number }[] = [
  { key: "name", label: "Nom", width: 200 },
  { key: "title", label: "Poste", width: 180 },
  { key: "company", label: "Entreprise", width: 180 },
  { key: "email", label: "Email", width: 220 },
  { key: "phone", label: "Téléphone", width: 150 },
  { key: "stage", label: "Étape", width: 130 },
  { key: "score", label: "Score", width: 80 },
  { key: "tags", label: "Étiquettes", width: 260 },
];
const TOTAL_W = GRIP_W + COLUMNS.reduce((s, c) => s + c.width, 0);

const tagColor = (tag: string) => {
  let h = 0;
  for (const ch of tag) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return HIGHLIGHTS[Math.abs(h) % HIGHLIGHTS.length]!;
};

const text = (lead: Lead, key: Key): string => {
  if (key === "stage") return stageLabels[lead.stage ?? "new"] ?? "";
  if (key === "score") return lead.score == null ? "" : String(lead.score);
  if (key === "tags") return (lead.tags ?? []).join(", ");
  return lead[key] ?? "";
};

/** Valeur saisie → patch serveur ; `null` si la saisie est refusée (message déjà affiché). */
function toPatch(key: Key, raw: string): Partial<Lead> | null {
  const v = raw.trim();
  if (key === "name" && !v) {
    toast.error("Le nom du prospect est obligatoire.");
    return null;
  }
  if (key === "score") {
    if (!v) return { score: null };
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > 10) {
      toast.error("Le score va de 0 à 10.");
      return null;
    }
    return { score: n };
  }
  return { [key]: v } as Partial<Lead>;
}

function moveId(ids: string[], fromId: string, toId: string): string[] {
  const next = [...ids];
  const from = next.indexOf(fromId);
  const to = next.indexOf(toId);
  if (from === -1 || to === -1) return ids;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function LeadSheetDialog({
  onClose,
  initialTab = ALL,
}: {
  onClose: () => void;
  initialTab?: string;
}) {
  const { leads, updateLead, setLeads } = useAppStore();
  const { resolved: theme } = useTheme();
  const dark = theme === "dark";
  const sink = useUndoSink();
  const lists = useLeadLists() ?? [];

  const [active, setActive] = useState<string>(initialTab);
  const [tagFilter, setTagFilter] = useState("");
  const [sel, setSel] = useState({ r: 0, c: 0 });
  const [editing, setEditing] = useState<string | null>(null);
  const [naming, setNaming] = useState<{ id: string | null; value: string } | null>(null);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [first, setFirst] = useState(0);
  const [viewH, setViewH] = useState(600);
  const gridRef = useRef<HTMLDivElement>(null);
  const history = useRef<{ past: Change[]; future: Change[] }>({ past: [], future: [] });
  const [, bump] = useState(0);

  const list = lists.find((l) => l.id === active) ?? null;
  const byId = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const allTags = useMemo(
    () => [...new Set(leads.flatMap((l) => l.tags ?? []))].sort((a, b) => a.localeCompare(b)),
    [leads],
  );

  // Lignes sélectionnables (`rows`) et lignes dessinées (`items`, avec les séparateurs de page).
  const { rows, items, itemOfRow } = useMemo(() => {
    const keep = (l: Lead) => !tagFilter || !!l.tags?.includes(tagFilter);
    const rows: Lead[] = [];
    const items: Item[] = [];
    const push = (l: Lead) => {
      items.push({ kind: "lead", lead: l, r: rows.length });
      rows.push(l);
    };
    if (!list) leads.filter(keep).forEach(push);
    else
      list.pages.forEach((p, page) => {
        if (list.pages.length > 1)
          items.push({ kind: "sep", page, name: p.name, count: p.leadIds.length });
        p.leadIds.forEach((id) => {
          const l = byId.get(id);
          if (l && keep(l)) push(l);
        });
      });
    const itemOfRow: number[] = [];
    items.forEach((it, i) => it.kind === "lead" && (itemOfRow[it.r] = i));
    return { rows, items, itemOfRow };
  }, [list, byId, leads, tagFilter]);

  const lead = rows[sel.r];
  const col = COLUMNS[sel.c]!;

  const record = (c: Change) => {
    history.current.past.push(c);
    history.current.future = [];
    sink.record();
    bump((n) => n + 1);
  };

  // --- Ordre (tri, glisser-déposer) : appliqué et enregistré, annulable ---
  const leadsRef = useRef(leads);
  leadsRef.current = leads;
  const applyOrder = useCallback(
    (listId: string | null, order: Order) => {
      if (listId) {
        void leadListActions.layout(listId, order as ListPage[]);
        return;
      }
      const ids = order as string[];
      const current = leadsRef.current;
      const map = new Map(current.map((l) => [l.id, l]));
      const placed = new Set(ids);
      const next = [
        ...ids.map((id) => map.get(id)).filter((l): l is Lead => !!l),
        ...current.filter((l) => !placed.has(l.id)),
      ];
      setLeads(next);
      serverReorderLeads(next.map((l) => l.id)).catch((e) => {
        setLeads(current);
        toast.error(errorMessage(e));
      });
    },
    [setLeads],
  );

  const changeOrder = (after: Order) => {
    const listId = list?.id ?? null;
    const before: Order = list ? list.pages : leads.map((l) => l.id);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    applyOrder(listId, after);
    record({ kind: "order", listId, before, after });
  };

  const sortBy = (key: SortKey) => {
    if (list) changeOrder(sortPages(list.pages, byId, key));
    else changeOrder([...leads].sort(compareLeads(key)).map((l) => l.id));
    toast.success(`Trié par ${SORT_LABELS[key].toLowerCase()} · Ctrl+Z pour annuler`);
  };

  const reorder = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    if (list) changeOrder(moveLeadBefore(list.pages, fromId, toId));
    else
      changeOrder(
        moveId(
          leads.map((l) => l.id),
          fromId,
          toId,
        ),
      );
  };

  // --- Cellules (historique local, rejoué via updateLead) ---
  const apply = (id: string, after: Partial<Lead>) => {
    const current = byId.get(id);
    if (!current) return;
    const before = Object.fromEntries(
      Object.keys(after).map((k) => [k, current[k as keyof Lead]]),
    ) as Partial<Lead>;
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    updateLead(id, after);
    record({ kind: "cell", id, before, after });
  };

  const finish = (save: boolean, value?: string, dr = 0) => {
    if (save && lead && value !== undefined) {
      const patch = toPatch(col.key, value);
      if (patch) apply(lead.id, patch);
    }
    setEditing(null);
    if (dr) setSel((s) => ({ ...s, r: Math.max(0, Math.min(rows.length - 1, s.r + dr)) }));
    requestAnimationFrame(() => sink.focus());
  };

  const keyRef = useRef<(e: React.KeyboardEvent) => void>(() => {});
  keyRef.current = (e) => {
    if (editing !== null || e.ctrlKey || e.metaKey || !lead) return;
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      Tab: [0, e.shiftKey ? -1 : 1],
    };
    const typed = col.key !== "stage" && col.key !== "tags";
    if (moves[e.key]) {
      e.preventDefault();
      const [dr, dc] = moves[e.key]!;
      setSel((s) => ({
        r: Math.max(0, Math.min(rows.length - 1, s.r + dr)),
        c: Math.max(0, Math.min(COLUMNS.length - 1, s.c + dc)),
      }));
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      setEditing(col.key === "tags" ? "" : text(lead, col.key));
    } else if ((e.key === "Delete" || e.key === "Backspace") && typed && col.key !== "name") {
      e.preventDefault();
      const patch = toPatch(col.key, "");
      if (patch) apply(lead.id, patch);
    } else if (e.key.length === 1 && typed) {
      e.preventDefault();
      setEditing(e.key);
    }
  };

  useEffect(() => {
    const replay = (c: Change, side: "before" | "after") => {
      if (c.kind === "cell") updateLead(c.id, c[side]);
      else applyOrder(c.listId, c[side]);
    };
    sink.bind({
      undo: () => {
        const c = history.current.past.pop();
        if (!c) return;
        history.current.future.push(c);
        replay(c, "before");
        setEditing(null);
        bump((n) => n + 1);
      },
      redo: () => {
        const c = history.current.future.pop();
        if (!c) return;
        history.current.past.push(c);
        replay(c, "after");
        bump((n) => n + 1);
      },
      key: (e) => keyRef.current(e),
    });
    sink.focus();
    return () => sink.bind(null);
  }, [sink, updateLead, applyOrder]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (!sink.isSink(t) && t?.closest("input, select, textarea")) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, sink]);

  useEffect(() => {
    const g = gridRef.current;
    if (!g) return;
    const ro = new ResizeObserver(() => setViewH(g.clientHeight));
    ro.observe(g);
    return () => ro.disconnect();
  }, []);

  // Garder la cellule choisie visible.
  useEffect(() => {
    const g = gridRef.current;
    if (!g) return;
    const top = (itemOfRow[sel.r] ?? 0) * ROW_H;
    if (top < g.scrollTop) g.scrollTop = top;
    else if (top + ROW_H + HEAD_H > g.scrollTop + g.clientHeight)
      g.scrollTop = top + ROW_H + HEAD_H - g.clientHeight;
  }, [sel.r, itemOfRow]);

  const switchTab = (id: string) => {
    setActive(id);
    setSel({ r: 0, c: 0 });
    setEditing(null);
    setConfirmTrash(false);
    if (gridRef.current) gridRef.current.scrollTop = 0;
  };

  // --- Listes ---
  const saveName = async () => {
    if (!naming) return;
    const name = naming.value.trim();
    setNaming(null);
    if (!name) return;
    if (naming.id) leadListActions.rename(naming.id, name);
    else {
      const created = await leadListActions.create(name);
      if (created) switchTab(created.id);
    }
  };

  const trashList = () => {
    if (!list) return;
    if (!confirmTrash) return setConfirmTrash(true);
    leadListActions.trash(list.id);
    switchTab(ALL);
    toast.success(`Liste « ${list.name} » supprimée`);
  };

  const exportCsv = () => {
    if (!rows.length) return toast.error("Aucun prospect à exporter");
    downloadCsv(csvFileName(list?.name ?? ALL_NAME), leadsToCsv(rows));
  };

  const removeTag = (l: Lead, tag: string) =>
    apply(l.id, { tags: (l.tags ?? []).filter((t) => t !== tag) });
  const addTag = (l: Lead, raw: string) => {
    const tag = raw.trim().slice(0, 60);
    if (tag && !(l.tags ?? []).includes(tag)) apply(l.id, { tags: [...(l.tags ?? []), tag] });
  };

  // Seules les lignes visibles sont dessinées.
  const start = Math.max(0, first - OVERSCAN);
  const end = Math.min(items.length, first + Math.ceil(viewH / ROW_H) + OVERSCAN);
  const tabs = [{ id: ALL, name: ALL_NAME, count: leads.length }].concat(
    lists.map((l) => ({
      id: l.id,
      name: l.name,
      count: l.pages.reduce((n, p) => n + p.leadIds.length, 0),
    })),
  );

  const cellEditor = (l: Lead, key: Key) => {
    if (key === "stage")
      return (
        <select
          autoFocus
          aria-label="Étape"
          defaultValue={l.stage ?? "new"}
          onChange={(e) => {
            apply(l.id, { stage: e.target.value as Lead["stage"] });
            finish(false);
          }}
          onBlur={() => finish(false)}
          onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), finish(false))}
          className="absolute inset-0 w-full bg-background px-2 text-[13px] outline outline-2 -outline-offset-2 outline-primary"
        >
          {Object.entries(stageLabels).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      );
    return (
      <input
        autoFocus
        aria-label={
          key === "tags" ? "Nouvelle étiquette" : COLUMNS.find((c) => c.key === key)?.label
        }
        list={key === "tags" ? "lead-sheet-tags" : undefined}
        placeholder={key === "tags" ? "Étiquette" : undefined}
        defaultValue={editing ?? ""}
        onKeyDown={(e) => {
          e.stopPropagation();
          const v = e.currentTarget.value;
          if (e.key === "Escape") {
            e.preventDefault();
            finish(false);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            if (key === "tags") {
              addTag(l, v);
              finish(false);
            } else finish(true, v, e.key === "Enter" ? (e.shiftKey ? -1 : 1) : 0);
          }
        }}
        onBlur={(e) => {
          if (key === "tags") {
            addTag(l, e.currentTarget.value);
            finish(false);
          } else finish(true, e.currentTarget.value);
        }}
        className={cn(
          "w-full bg-background px-2 text-[13px] outline outline-2 -outline-offset-2 outline-primary",
          key === "tags" ? "h-7 min-w-24 flex-1 rounded" : "absolute inset-0",
        )}
      />
    );
  };

  const leadRow = (l: Lead, r: number) => (
    <tr
      key={l.id}
      style={{ height: ROW_H }}
      onDragOver={(e) => dragId && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (dragId) reorder(dragId, l.id);
        setDragId(null);
      }}
      className={cn(dragId === l.id && "opacity-40")}
    >
      <td
        draggable={!tagFilter}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, l.id);
          e.dataTransfer.effectAllowed = "copyMove";
          setDragId(l.id);
        }}
        onDragEnd={() => setDragId(null)}
        title={tagFilter ? undefined : "Glisser pour déplacer"}
        className={cn(
          "sticky left-0 z-[1] border-b border-r border-border bg-surface text-center text-muted-foreground",
          !tagFilter && "cursor-grab",
          r === sel.r && "bg-[color-mix(in_oklab,var(--primary)_16%,var(--surface))]",
        )}
      >
        <GripVertical className="mx-auto size-4" aria-hidden />
      </td>
      {COLUMNS.map((c, ci) => {
        const selected = r === sel.r && ci === sel.c;
        const isEditing = selected && editing !== null;
        return (
          <td
            key={c.key}
            onMouseDown={() => {
              if (!selected) setEditing(null);
              setSel({ r, c: ci });
            }}
            onDoubleClick={() => setEditing(c.key === "tags" ? "" : text(l, c.key))}
            className={cn(
              "relative truncate whitespace-nowrap border-b border-r border-border px-2",
              c.key === "score" && "text-right tabular-nums",
              // Le nom reste visible pendant le défilement horizontal.
              ci === 0 && "sticky left-10 z-[1] bg-background font-medium",
              selected && "outline outline-2 -outline-offset-2 outline-primary",
            )}
          >
            {c.key === "tags" ? (
              <div className="flex items-center gap-1 overflow-hidden">
                {(l.tags ?? []).map((t) => (
                  <span
                    key={t}
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full pl-2 pr-1 text-xs text-black/80"
                    style={{ background: tagColor(t) }}
                  >
                    {t}
                    <button
                      type="button"
                      aria-label={`Retirer l'étiquette ${t}`}
                      onClick={() => removeTag(l, t)}
                      className="grid size-4 place-items-center rounded-full hover:bg-black/10"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                {isEditing ? (
                  cellEditor(l, "tags")
                ) : (
                  <button
                    type="button"
                    aria-label="Ajouter une étiquette"
                    onClick={() => {
                      setSel({ r, c: ci });
                      setEditing("");
                    }}
                    className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                  >
                    <Plus className="size-3.5" />
                  </button>
                )}
              </div>
            ) : isEditing ? (
              cellEditor(l, c.key)
            ) : (
              text(l, c.key)
            )}
          </td>
        );
      })}
    </tr>
  );

  const separatorRow = (it: Extract<Item, { kind: "sep" }>) => (
    <tr
      key={`sep-${it.page}`}
      style={{ height: ROW_H }}
      onDragOver={(e) => dragId && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (dragId && list) changeOrder(moveLead(list.pages, dragId, it.page, 0));
        setDragId(null);
      }}
    >
      <td colSpan={COLUMNS.length + 1} className="border-b border-border bg-surface/40 px-3">
        <div className="sticky left-3 flex w-[min(100%,calc(100vw-6rem))] items-center gap-3">
          <span className="shrink-0 text-xs font-medium text-muted-foreground">
            Page {it.page + 1}
            {it.name && ` · ${it.name}`}
          </span>
          {/* Ligne de séparation fixe : visible ici, absente du CSV. */}
          <span aria-hidden className="h-0.5 flex-1 rounded-full bg-foreground/20" />
          <span className="text-xs tabular-nums text-muted-foreground">{it.count}</span>
        </div>
      </td>
    </tr>
  );

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tableur des prospects"
      className={cn(
        "fixed inset-0 z-[250] flex flex-col text-foreground outline-none animate-[fade-in-up_180ms_ease-out_both]",
        dark ? "bg-black/85" : "bg-white/80",
        "backdrop-blur-xl",
      )}
      onPointerUpCapture={() =>
        window.setTimeout(() => {
          if (!document.activeElement?.closest("input, select, textarea")) sink.focus();
        }, 0)
      }
    >
      {sink.element}
      <datalist id="lead-sheet-tags">
        {allTags.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      <header
        className={cn(
          "flex h-14 shrink-0 items-center gap-2 border-b px-2 sm:px-4",
          dark ? "border-white/10 bg-black/40" : "border-black/5 bg-white/70",
        )}
      >
        <FileSpreadsheet className="ml-1 size-5 shrink-0 text-primary" />
        <div className="ml-1 min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">Tableur</p>
          <p className="truncate text-xs text-muted-foreground">
            {list?.name ?? ALL_NAME} · {rows.length} prospect{rows.length > 1 ? "s" : ""}
            {list && list.pages.length > 1 && ` · ${list.pages.length} pages`}
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-background/70 px-3 text-sm font-medium transition-colors hover:bg-secondary/70"
        >
          <Download className="size-4" />
          <span className="max-sm:hidden">Exporter .csv</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le tableur"
          className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 p-2 sm:p-4">
        <div className="flex w-full flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl">
          <div
            role="toolbar"
            aria-label="Tableur"
            className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border px-2 py-2"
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
            <label className="inline-flex h-8 items-center gap-2 rounded-md border border-border px-2 text-[13px]">
              <ListOrdered className="size-4 text-muted-foreground" aria-hidden />
              <select
                aria-label={list ? "Trier chaque page" : "Trier les prospects"}
                value=""
                onChange={(e) => e.target.value && sortBy(e.target.value as SortKey)}
                className="bg-transparent outline-none"
              >
                <option value="">
                  {list && list.pages.length > 1 ? "Trier chaque page" : "Trier"}
                </option>
                {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                  <option key={k} value={k}>
                    {SORT_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <select
              aria-label="Filtrer par étiquette"
              value={tagFilter}
              onChange={(e) => {
                setTagFilter(e.target.value);
                setSel({ r: 0, c: sel.c });
              }}
              className="h-8 rounded-md border border-border bg-background px-2 text-[13px]"
            >
              <option value="">Toutes les étiquettes</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {list && (
              <>
                <Divider />
                <button
                  type="button"
                  onClick={() => changeOrder(addPage(list.pages))}
                  className="inline-flex h-8 items-center gap-2 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
                >
                  <Plus className="size-4" /> Nouvelle page
                </button>
                <button
                  type="button"
                  onClick={() => lead && leadListActions.remove(list.id, [lead.id])}
                  disabled={!lead}
                  className="h-8 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground disabled:opacity-50"
                >
                  Retirer de la liste
                </button>
                <button
                  type="button"
                  onClick={trashList}
                  onBlur={() => setConfirmTrash(false)}
                  className={cn(
                    "inline-flex h-8 items-center gap-2 rounded-md px-2 text-[13px] transition-colors",
                    confirmTrash
                      ? "bg-destructive text-destructive-foreground"
                      : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
                  )}
                >
                  <Trash2 className="size-4" />
                  {confirmTrash ? "Confirmer la suppression" : "Supprimer la liste"}
                </button>
              </>
            )}
          </div>

          <div
            ref={gridRef}
            onScroll={(e) => setFirst(Math.floor(e.currentTarget.scrollTop / ROW_H))}
            className="scroll-x-bar min-h-0 flex-1 overflow-auto"
          >
            {items.length === 0 ? (
              <p className="py-20 text-center text-sm text-muted-foreground">
                {list ? "Liste vide. Glissez des prospects sur son onglet." : "Aucun prospect."}
              </p>
            ) : (
              <table
                className="table-fixed border-separate border-spacing-0 text-[13px]"
                style={{ width: TOTAL_W }}
              >
                <colgroup>
                  <col style={{ width: GRIP_W }} />
                  {COLUMNS.map((c) => (
                    <col key={c.key} style={{ width: c.width }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-20">
                  <tr style={{ height: HEAD_H }}>
                    <th className="sticky left-0 z-10 border-b border-r border-border bg-surface" />
                    {COLUMNS.map((c, i) => (
                      <th
                        key={c.key}
                        className={cn(
                          "border-b border-r border-border bg-surface px-2 text-left text-xs font-medium text-muted-foreground",
                          i === sel.c && "text-foreground",
                          i === 0 && "sticky left-10 z-10",
                        )}
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {start > 0 && <tr aria-hidden style={{ height: start * ROW_H }} />}
                  {items
                    .slice(start, end)
                    .map((it) => (it.kind === "sep" ? separatorRow(it) : leadRow(it.lead, it.r)))}
                  {end < items.length && (
                    <tr aria-hidden style={{ height: (items.length - end) * ROW_H }} />
                  )}
                </tbody>
              </table>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Feuilles"
            className="scroll-x-bar flex shrink-0 items-center gap-1 overflow-x-auto border-t border-border bg-surface/50 px-2 py-2"
          >
            {tabs.map((t) =>
              naming?.id === t.id ? (
                <input
                  key={t.id}
                  autoFocus
                  aria-label="Nom de la liste"
                  value={naming.value}
                  maxLength={80}
                  onChange={(e) => setNaming({ id: t.id, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveName();
                    if (e.key === "Escape") setNaming(null);
                  }}
                  onBlur={() => void saveName()}
                  className="h-7 w-40 rounded-md border border-primary bg-background px-2 text-xs"
                />
              ) : (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={t.id === active}
                  onClick={() => switchTab(t.id)}
                  onDoubleClick={() => t.id !== ALL && setNaming({ id: t.id, value: t.name })}
                  title={t.id === ALL ? undefined : "Double-clic pour renommer"}
                  onDragOver={(e) => {
                    if (dragId && t.id !== ALL && t.id !== active) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "copy";
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId && t.id !== ALL) leadListActions.add(t.id, [dragId]);
                    setDragId(null);
                  }}
                  className={cn(
                    "shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors",
                    t.id === active
                      ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                      : "text-muted-foreground hover:text-foreground",
                    dragId && t.id !== ALL && t.id !== active && "ring-1 ring-dashed ring-primary",
                  )}
                >
                  {t.name}
                  <span className="ml-2 tabular-nums text-muted-foreground">{t.count}</span>
                </button>
              ),
            )}
            {naming?.id === null ? (
              <input
                autoFocus
                aria-label="Nom de la nouvelle liste"
                placeholder="Nom de la liste"
                value={naming.value}
                maxLength={80}
                onChange={(e) => setNaming({ id: null, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void saveName();
                  if (e.key === "Escape") setNaming(null);
                }}
                onBlur={() => void saveName()}
                className="h-7 w-40 rounded-md border border-primary bg-background px-2 text-xs"
              />
            ) : (
              <ToolButton
                size="sm"
                label="Nouvelle liste"
                onClick={() => setNaming({ id: null, value: "" })}
              >
                <Plus className="size-4" />
              </ToolButton>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
