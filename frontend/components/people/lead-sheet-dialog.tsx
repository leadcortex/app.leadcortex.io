// frontend/components/people/lead-sheet-dialog.tsx
// Tableur des prospects : modale presque plein écran (même coque que la visionneuse de
// fichiers). Le Tableur sert à filtrer et à sortir de vrais fichiers pour l'équipe ;
// les tableaux de la page restent la base de travail.
// Onglets : « Tous les prospects » (ses pages = la pagination réelle du tableau de la page)
// et une feuille par liste. Les pages sont séparées par une ligne fixe, numérotées sur le
// rail de gauche, et se replient. Ranger : glisser-déposer, clic droit « Déplacer vers ›»,
// ou la barre de sélection (plusieurs lignes à la fois). Tout s'annule avec Ctrl+Z.

"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  GripVertical,
  Layers,
  ListOrdered,
  Plus,
  Redo2,
  Tag,
  Trash2,
  Undo2,
  X,
} from "@/components/icons";
import { Divider, HIGHLIGHTS, ToolButton } from "@/components/file-viewer/viewer-ui";
import { useUndoSink } from "@/components/file-viewer/use-undo-sink";
import { ContextMenu, type ContextMenuItem } from "@/components/common/context-menu";
import { CustomSelect } from "@/components/common/custom-select";
import { PageBadge } from "@/components/common/collapsible-rule";
import { useAppStore } from "@/lib/state/store";
import { useTheme } from "@/lib/core/theme";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/core/utils";
import { csvFileName, downloadCsv, leadsToCsv } from "@/lib/people/csv";
import { errorMessage, serverLeadsLayout } from "@/lib/people/lead-sync";
import {
  addPage,
  applyGlobalPages,
  compareLeads,
  dropEmptyPages,
  flattenPages,
  globalPages,
  moveLeads,
  moveLeadsBefore,
  pruneEmptied,
  SORT_LABELS,
  sortPages,
  type ListPage,
  type SortKey,
} from "@/lib/people/list-layout";
import { stageLabels } from "@/lib/people/preferences";
import { leadListActions, useLeadLists } from "@/lib/people/use-lead-lists";
import type { Lead } from "@/lib/data/mock-data";

type Key = "name" | "title" | "company" | "email" | "phone" | "stage" | "score" | "tags";
type Change =
  | { kind: "cell"; id: string; before: Partial<Lead>; after: Partial<Lead> }
  | { kind: "order"; listId: string | null; before: ListPage[]; after: ListPage[] };
type Item =
  | { kind: "sep"; page: number; name: string; count: number; open: boolean }
  | { kind: "empty"; page: number }
  | { kind: "lead"; lead: Lead; r: number; page: number };

const ALL = "all";
const ALL_NAME = "Tous les prospects";
const ROW_H = 36;
const HEAD_H = 32;
const RAIL_W = 32;
const CHECK_W = 52;
const OVERSCAN = 12;
const DRAG_TYPE = "application/x-sonavit-lead";

const COLUMNS: { key: Key; label: string; width: number }[] = [
  { key: "name", label: "Nom", width: 200 },
  { key: "title", label: "Poste", width: 180 },
  { key: "company", label: "Entreprise", width: 180 },
  { key: "email", label: "Email", width: 220 },
  { key: "phone", label: "Téléphone", width: 150 },
  { key: "stage", label: "Étape", width: 140 },
  { key: "score", label: "Score", width: 80 },
  { key: "tags", label: "Étiquettes", width: 260 },
];
const TOTAL_W = RAIL_W + CHECK_W + COLUMNS.reduce((s, c) => s + c.width, 0);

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

/** Garde la disposition locale à jour des prospects ajoutés ou supprimés ailleurs. */
function reconcile(layout: ListPage[], leads: Lead[]): ListPage[] {
  const alive = new Set(leads.map((l) => l.id));
  const pages = layout.map((p) => ({ ...p, leadIds: p.leadIds.filter((id) => alive.has(id)) }));
  const placed = new Set(flattenPages(pages));
  const missing = leads.filter((l) => !placed.has(l.id)).map((l) => l.id);
  if (missing.length) {
    const last = pages[pages.length - 1]!;
    pages[pages.length - 1] = { ...last, leadIds: [...last.leadIds, ...missing] };
  }
  return pages;
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export function LeadSheetDialog({
  onClose,
  initialTab = ALL,
  pageSize = 50,
}: {
  onClose: () => void;
  initialTab?: string;
  /** « Lignes par page » de la page Prospects : taille des pages automatiques. */
  pageSize?: number;
}) {
  const { leads, updateLead, setLeads } = useAppStore();
  const { resolved: theme } = useTheme();
  // Sur mobile, seul un Nom étroit reste figé : rail + case + Nom prenaient 70 % de l'écran.
  const isMobile = useIsMobile();
  const pin = isMobile ? "" : "sticky";
  const nameW = isMobile ? 120 : COLUMNS[0].width;
  const nameLeft = isMobile ? 0 : RAIL_W + CHECK_W;
  // Sur mobile : pas de glisser-déposer, donc ni poignée ni rail large.
  const railW = isMobile ? 12 : RAIL_W;
  const checkW = isMobile ? 36 : CHECK_W;
  const dark = theme === "dark";
  const sink = useUndoSink();
  const lists = useLeadLists() ?? [];

  const [active, setActive] = useState<string>(initialTab);
  const [tagFilter, setTagFilter] = useState("");
  const [sel, setSel] = useState({ r: 0, c: 0 });
  const [editing, setEditing] = useState<string | null>(null);
  const [naming, setNaming] = useState<{ id: string | null; value: string } | null>(null);
  const [pageNaming, setPageNaming] = useState<{ page: number; value: string } | null>(null);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [dragIds, setDragIds] = useState<string[] | null>(null);
  const [overPage, setOverPage] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null);
  const [first, setFirst] = useState(0);
  const [viewH, setViewH] = useState(600);
  const gridRef = useRef<HTMLDivElement>(null);
  const history = useRef<{ past: Change[]; future: Change[] }>({ past: [], future: [] });
  const [, bump] = useState(0);

  // Disposition de « Tous les prospects » : figée à l'ouverture, puis tenue ici
  // (une page créée vide reste jusqu'à la fermeture).
  const [globalLayout, setGlobalLayout] = useState<ListPage[]>(() => globalPages(leads, pageSize));
  const allLayout = useMemo(() => reconcile(globalLayout, leads), [globalLayout, leads]);

  const list = lists.find((l) => l.id === active) ?? null;
  const pages = list ? list.pages : allLayout;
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
    const multi = pages.length > 1;
    pages.forEach((p, page) => {
      const open = !closed.has(page);
      if (multi) items.push({ kind: "sep", page, name: p.name, count: p.leadIds.length, open });
      if (!open) return;
      let shown = 0;
      p.leadIds.forEach((id) => {
        const l = byId.get(id);
        if (!l || !keep(l)) return;
        items.push({ kind: "lead", lead: l, r: rows.length, page });
        rows.push(l);
        shown++;
      });
      if (multi && shown === 0) items.push({ kind: "empty", page });
    });
    const itemOfRow: number[] = [];
    items.forEach((it, i) => it.kind === "lead" && (itemOfRow[it.r] = i));
    return { rows, items, itemOfRow };
  }, [pages, byId, tagFilter, closed]);

  const lead = rows[sel.r];
  const col = COLUMNS[sel.c]!;
  const pageOf = (id: string) => pages.findIndex((p) => p.leadIds.includes(id));

  const record = (c: Change) => {
    history.current.past.push(c);
    history.current.future = [];
    sink.record();
    bump((n) => n + 1);
  };

  // --- Ordre et pages : appliqués, enregistrés, annulables ---
  const leadsRef = useRef(leads);
  leadsRef.current = leads;
  const applyOrder = useCallback(
    (listId: string | null, order: ListPage[]) => {
      if (listId) {
        void leadListActions.layout(listId, order);
        return;
      }
      setGlobalLayout(order);
      const current = leadsRef.current;
      setLeads(applyGlobalPages(current, order));
      const filled = order.filter((p) => p.leadIds.length).map((p) => p.leadIds);
      serverLeadsLayout(filled.length ? filled : [[]]).catch((e) => {
        setLeads(current);
        toast.error(errorMessage(e));
      });
    },
    [setLeads],
  );

  const changeOrder = (after: ListPage[]) => {
    const listId = list?.id ?? null;
    const before = pages;
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    applyOrder(listId, after);
    record({ kind: "order", listId, before, after });
  };
  /** Un déplacement qui vide une page la retire ; une page créée vide attend la fermeture. */
  const moveOrder = (after: ListPage[], base = pages) => changeOrder(pruneEmptied(base, after));

  const sortBy = (key: SortKey) => {
    const custom = list || leads.some((l) => (l.page ?? 0) > 0) || pages.length === 1;
    if (custom) changeOrder(sortPages(pages, byId, key));
    // Pages automatiques : trier tout, puis redécouper.
    else changeOrder([{ name: "", leadIds: [...leads].sort(compareLeads(key)).map((l) => l.id) }]);
    toast.success(
      `Trié par ${SORT_LABELS[key].toLowerCase()}${pages.length > 1 ? " dans chaque page" : ""} · Ctrl+Z pour annuler`,
    );
  };

  /** Lignes visées : la sélection si la ligne en fait partie, sinon la ligne seule. */
  const targetsFor = (id: string) =>
    checked.has(id) ? rows.map((l) => l.id).filter((x) => checked.has(x)) : [id];
  const selectedIds = useMemo(
    () => rows.map((l) => l.id).filter((id) => checked.has(id)),
    [rows, checked],
  );

  const moveToPage = (ids: string[], page: number) => {
    if (!ids.length) return;
    const base = page >= pages.length ? addPage(pages) : pages;
    const to = Math.min(page, base.length - 1);
    const after = pruneEmptied(base, moveLeads(base, ids, to));
    changeOrder(after);
    // Numéro réel : une page vidée par le déplacement a pu disparaître.
    const landed = after.findIndex((p) => p.leadIds.includes(ids[0]!));
    setClosed(new Set());
    toast.success(
      `${ids.length > 1 ? plural(ids.length, "prospect") + " déplacés" : "Déplacé"} en page ${landed + 1}`,
    );
  };
  const moveToEdge = (ids: string[], edge: "top" | "bottom") => {
    const page = pageOf(ids[0]!);
    if (page < 0) return;
    moveOrder(moveLeads(pages, ids, page, edge === "top" ? 0 : undefined));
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

  // --- Sélection de lignes ---
  const toggleRow = (r: number, e?: { shiftKey?: boolean }) => {
    const id = rows[r]?.id;
    if (!id) return;
    setChecked((prev) => {
      const next = new Set(prev);
      if (e?.shiftKey && anchor !== null) {
        const [a, b] = anchor < r ? [anchor, r] : [r, anchor];
        for (let i = a; i <= b; i++) next.add(rows[i]!.id);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setAnchor(r);
  };
  const allChecked = rows.length > 0 && selectedIds.length === rows.length;
  const toggleAll = () => setChecked(allChecked ? new Set() : new Set(rows.map((l) => l.id)));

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
    } else if (e.key === " " && e.shiftKey) {
      // Maj+Espace : cocher la ligne (comme dans un tableur).
      e.preventDefault();
      toggleRow(sel.r);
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

  // Fermeture : les pages créées restées vides disparaissent.
  const close = useCallback(() => {
    for (const l of lists) {
      if (l.pages.length > 1 && l.pages.some((p) => !p.leadIds.length))
        void leadListActions.layout(l.id, dropEmptyPages(l.pages));
    }
    onClose();
  }, [lists, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (!sink.isSink(t) && t?.closest("input, select, textarea")) return;
      e.preventDefault();
      if (checked.size) return setChecked(new Set());
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, sink, checked.size]);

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
    setChecked(new Set());
    setClosed(new Set());
    setAnchor(null);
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
  const savePageName = () => {
    if (!pageNaming || !list) return setPageNaming(null);
    const value = pageNaming.value.trim().slice(0, 40);
    const { page } = pageNaming;
    setPageNaming(null);
    if (value !== list.pages[page]?.name)
      changeOrder(list.pages.map((p, i) => (i === page ? { ...p, name: value } : p)));
  };

  const addToList = (listId: string, ids: string[]) => leadListActions.add(listId, ids);
  const addToNewList = async (ids: string[]) => {
    const created = await leadListActions.create(`Liste ${lists.length + 1}`);
    if (created) leadListActions.add(created.id, ids);
  };

  const trashList = () => {
    if (!list) return;
    if (!confirmTrash) return setConfirmTrash(true);
    leadListActions.trash(list.id);
    switchTab(ALL);
    toast.success(`Liste « ${list.name} » supprimée`);
  };

  const exportCsv = (only?: string[]) => {
    const out = only ? rows.filter((l) => only.includes(l.id)) : rows;
    if (!out.length) return toast.error("Aucun prospect à exporter");
    downloadCsv(csvFileName(list?.name ?? ALL_NAME), leadsToCsv(out));
  };
  const copyEmails = (ids: string[]) => {
    const emails = ids.map((id) => byId.get(id)?.email).filter(Boolean);
    if (!emails.length) return toast.error("Aucun email");
    void navigator.clipboard?.writeText(emails.join(", "));
    toast.success(`${plural(emails.length, "email")} copié${emails.length > 1 ? "s" : ""}`);
  };

  const removeTag = (l: Lead, tag: string) =>
    apply(l.id, { tags: (l.tags ?? []).filter((t) => t !== tag) });
  const addTag = (l: Lead, raw: string) => {
    const tag = raw.trim().slice(0, 60);
    if (tag && !(l.tags ?? []).includes(tag)) apply(l.id, { tags: [...(l.tags ?? []), tag] });
  };

  // --- Menus « Déplacer vers » et « Ajouter à une liste » (clic droit et barre) ---
  const pageItems = (ids: string[]): ContextMenuItem[] => {
    const current = ids.length === 1 ? pageOf(ids[0]!) : -1;
    return [
      ...pages.map((p, i) => ({
        id: `p-${i}`,
        label: `Page ${i + 1}${p.name ? ` · ${p.name}` : ""}`,
        disabled: i === current,
        onSelect: () => moveToPage(ids, i),
      })),
      {
        id: "p-new",
        label: "Nouvelle page",
        icon: Plus,
        separatorBefore: true,
        onSelect: () => moveToPage(ids, pages.length),
      },
    ];
  };
  const listItems = (ids: string[]): ContextMenuItem[] => [
    ...lists
      .filter((l) => l.id !== list?.id)
      .map((l) => ({ id: `l-${l.id}`, label: l.name, onSelect: () => addToList(l.id, ids) })),
    {
      id: "l-new",
      label: "Nouvelle liste",
      icon: Plus,
      separatorBefore: lists.some((l) => l.id !== list?.id),
      onSelect: () => void addToNewList(ids),
    },
  ];

  const openContext = (e: React.MouseEvent, r: number) => {
    e.preventDefault();
    openMenuAt(r, e.clientX, e.clientY);
  };
  const openMenuAt = (r: number, x: number, y: number) => {
    const id = rows[r]?.id;
    if (!id) return;
    if (!checked.has(id)) {
      setChecked(new Set([id]));
      setAnchor(r);
    }
    setSel((s) => ({ ...s, r }));
    setCtx({ x, y });
  };

  // Seules les lignes visibles sont dessinées.
  const start = Math.max(0, first - OVERSCAN);
  const end = Math.min(items.length, first + Math.ceil(viewH / ROW_H) + OVERSCAN);
  const tabs = lists.map((l) => ({
    id: l.id,
    name: l.name,
    count: l.pages.reduce((n, p) => n + p.leadIds.length, 0),
  }));
  const multiPage = pages.length > 1;

  const cellEditor = (l: Lead, key: Key) => {
    if (key === "stage")
      return (
        <CustomSelect
          defaultOpen
          value={l.stage ?? "new"}
          title="Étape"
          options={Object.entries(stageLabels).map(([value, label]) => ({ value, label }))}
          onChange={(v) => apply(l.id, { stage: v as Lead["stage"] })}
          onClose={() => finish(false)}
          trigger={
            <button
              type="button"
              className="absolute inset-0 flex w-full items-center justify-between gap-1 bg-background px-2 text-left text-[13px] outline outline-2 -outline-offset-2 outline-primary"
            >
              <span className="truncate">{stageLabels[l.stage ?? "new"]}</span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          }
        />
      );
    if (key === "tags")
      return (
        <TagInput
          tags={allTags.filter((t) => !(l.tags ?? []).includes(t))}
          onDone={(v) => {
            if (v !== null) addTag(l, v);
            finish(false);
          }}
        />
      );
    return (
      <input
        autoFocus
        aria-label={COLUMNS.find((c) => c.key === key)?.label}
        defaultValue={editing ?? ""}
        onKeyDown={(e) => {
          e.stopPropagation();
          const v = e.currentTarget.value;
          if (e.key === "Escape") {
            e.preventDefault();
            finish(false);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            finish(true, v, e.key === "Enter" ? (e.shiftKey ? -1 : 1) : 0);
          }
        }}
        onBlur={(e) => finish(true, e.currentTarget.value)}
        className="absolute inset-0 w-full bg-background px-2 text-[13px] outline outline-2 -outline-offset-2 outline-primary"
      />
    );
  };

  const railCell = (badge?: React.ReactNode) => (
    <td className={cn(pin, "left-0 z-[2] border-b border-border bg-surface p-0")}>
      <span className="relative flex h-full items-center justify-center">
        {multiPage && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-foreground/25"
          />
        )}
        {badge && !isMobile && <span className="relative">{badge}</span>}
      </span>
    </td>
  );

  const dropOn = (e: React.DragEvent, after: (ids: string[]) => ListPage[]) => {
    e.preventDefault();
    const ids = dragIds;
    setDragIds(null);
    setOverPage(null);
    if (ids?.length) moveOrder(after(ids));
  };

  const leadRow = (l: Lead, r: number, page: number) => {
    const isChecked = checked.has(l.id);
    return (
      <tr
        key={l.id}
        style={{ height: ROW_H }}
        onDragOver={(e) => {
          if (!dragIds) return;
          e.preventDefault();
          setOverPage(page);
        }}
        onDrop={(e) => dropOn(e, (ids) => moveLeadsBefore(pages, ids, l.id))}
        onContextMenu={(e) => openContext(e, r)}
        className={cn(dragIds?.includes(l.id) && "opacity-40")}
      >
        {railCell()}
        <td
          draggable={!tagFilter && !isMobile}
          onDragStart={(e) => {
            const ids = targetsFor(l.id);
            e.dataTransfer.setData(DRAG_TYPE, ids.join(","));
            e.dataTransfer.effectAllowed = "copyMove";
            setDragIds(ids);
          }}
          onDragEnd={() => {
            setDragIds(null);
            setOverPage(null);
          }}

          className={cn(
            pin,
            "z-[1] border-b border-r border-border bg-surface",
            !tagFilter && !isMobile && "cursor-grab",
            (r === sel.r || isChecked) &&
              "bg-[color-mix(in_oklab,var(--primary)_16%,var(--surface))]",
          )}
          style={isMobile ? undefined : { left: RAIL_W }}
        >
          <span className="flex items-center justify-center gap-1">
            <input
              type="checkbox"
              checked={isChecked}
              aria-label={`Sélectionner ${l.name}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleRow(r, e);
              }}
              onChange={() => {}}
              className="size-3.5 accent-[var(--primary)]"
            />
            {/* Un appui ouvre le menu « Déplacer vers » ; masqué sur mobile, peu pratique au doigt. */}
            {!isMobile && (
              <button
                type="button"
                aria-label={`Déplacer ${l.name}`}
                title="Appuyer pour déplacer · ou glisser"
                onClick={(e) => {
                  const b = e.currentTarget.getBoundingClientRect();
                  openMenuAt(r, b.right, b.top);
                }}
                className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
              >
                <GripVertical className="size-4" aria-hidden />
              </button>
            )}
          </span>
        </td>
        {COLUMNS.map((c, ci) => {
          const selected = r === sel.r && ci === sel.c;
          const isEditing = selected && editing !== null;
          return (
            <td
              key={c.key}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                if (!selected) setEditing(null);
                setSel({ r, c: ci });
              }}
              onDoubleClick={() => setEditing(c.key === "tags" ? "" : text(l, c.key))}
              className={cn(
                "relative truncate whitespace-nowrap border-b border-r border-border px-2",
                c.key === "score" && "text-right tabular-nums",
                isChecked && "bg-primary/5",
                // Le nom reste visible pendant le défilement horizontal.
                ci === 0 && "sticky z-[1] bg-background font-medium",
                ci === 0 &&
                  isChecked &&
                  "bg-[color-mix(in_oklab,var(--primary)_5%,var(--background))]",
                selected && "outline outline-2 -outline-offset-2 outline-primary",
              )}
              style={ci === 0 ? { left: nameLeft } : undefined}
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
  };

  const separatorRow = (it: Extract<Item, { kind: "sep" }>) => (
    <tr
      key={`sep-${it.page}`}
      style={{ height: ROW_H }}
      onDragOver={(e) => {
        if (!dragIds) return;
        e.preventDefault();
        setOverPage(it.page);
      }}
      onDrop={(e) => dropOn(e, (ids) => moveLeads(pages, ids, it.page, 0))}
    >
      {railCell(<PageBadge n={it.page + 1} active={overPage === it.page} />)}
      <td colSpan={COLUMNS.length + 1} className="border-b border-border bg-surface/40 px-2">
        <div
          className="sticky flex w-[min(100%,calc(100vw-8rem))] items-center gap-3"
          style={{ left: railW + 8 }}
        >
          {pageNaming?.page === it.page ? (
            <input
              autoFocus
              aria-label="Nom de la page"
              placeholder={`Page ${it.page + 1}`}
              value={pageNaming.value}
              maxLength={40}
              onChange={(e) => setPageNaming({ page: it.page, value: e.target.value })}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") savePageName();
                if (e.key === "Escape") setPageNaming(null);
              }}
              onBlur={savePageName}
              className="h-7 w-48 rounded-md border border-primary bg-background px-2 text-xs"
            />
          ) : (
            <button
              type="button"
              aria-expanded={it.open}
              onClick={() =>
                setClosed((prev) => {
                  const next = new Set(prev);
                  if (next.has(it.page)) next.delete(it.page);
                  else next.add(it.page);
                  return next;
                })
              }
              onDoubleClick={() => list && setPageNaming({ page: it.page, value: it.name })}
              title={
                list ? "Clic : masquer ou afficher · double-clic : nommer" : "Masquer ou afficher"
              }
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Page {it.page + 1}
              {it.name && ` · ${it.name}`}
              <ChevronRight
                className={cn("size-3.5 transition-transform duration-150", it.open && "rotate-90")}
              />
            </button>
          )}
          {/* Ligne de séparation fixe : visible ici, absente du CSV. */}
          <span
            aria-hidden
            className={cn(
              "h-0.5 flex-1 rounded-full bg-foreground/20",
              overPage === it.page && "bg-primary",
            )}
          />
          <span className="text-xs tabular-nums text-muted-foreground">{it.count}</span>
        </div>
      </td>
    </tr>
  );

  const emptyRow = (it: Extract<Item, { kind: "empty" }>) => (
    <tr
      key={`empty-${it.page}`}
      style={{ height: ROW_H }}
      onDragOver={(e) => {
        if (!dragIds) return;
        e.preventDefault();
        setOverPage(it.page);
      }}
      onDrop={(e) => dropOn(e, (ids) => moveLeads(pages, ids, it.page))}
    >
      {railCell()}
      <td
        colSpan={COLUMNS.length + 1}
        className={cn(
          "border-b border-border px-3 text-xs text-muted-foreground",
          overPage === it.page && "bg-primary/5",
        )}
      >
        <span className="sticky" style={{ left: railW + 12 }}>
          {tagFilter
            ? "Aucun prospect de cette page n'a cette étiquette."
            : "Page vide : glissez des prospects ici, ou clic droit › Déplacer vers. Elle disparaît à la fermeture si elle reste vide."}
        </span>
      </td>
    </tr>
  );

  const ctxIds = ctx ? selectedIds : [];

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
          if (
            !document.activeElement?.closest("input, select, textarea, [role=listbox], [role=menu]")
          )
            sink.focus();
        }, 0)
      }
    >
      {sink.element}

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
            {list?.name ?? ALL_NAME} · {plural(rows.length, "prospect")}
            {multiPage && ` · ${pages.length} pages`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportCsv()}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Download className="size-4" />
          <span className="max-sm:hidden">Exporter .csv</span>
        </button>
        <button
          type="button"
          onClick={close}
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
            {selectedIds.length > 0 ? (
              <>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  {plural(selectedIds.length, "sélectionné")}
                </span>
                <Divider />
                <MenuButton icon={Layers} label="Déplacer vers" items={pageItems(selectedIds)} />
                <MenuButton
                  icon={FileSpreadsheet}
                  label="Ajouter à une liste"
                  items={listItems(selectedIds)}
                />
                {list && (
                  <BarButton
                    onClick={() => {
                      leadListActions.remove(list.id, selectedIds);
                      setChecked(new Set());
                    }}
                  >
                    Retirer de la liste
                  </BarButton>
                )}
                <BarButton onClick={() => copyEmails(selectedIds)}>
                  <Copy className="size-4" /> Copier les emails
                </BarButton>
                <BarButton onClick={() => exportCsv(selectedIds)}>
                  <Download className="size-4" /> Exporter la sélection
                </BarButton>
                <BarButton onClick={() => setChecked(new Set())} label="Tout désélectionner">
                  <X className="size-4" />
                </BarButton>
              </>
            ) : (
              <>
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
                <CustomSelect
                  value=""
                  title={multiPage ? "Trier chaque page" : "Trier"}
                  options={(Object.keys(SORT_LABELS) as SortKey[]).map((k) => ({
                    value: k,
                    label: SORT_LABELS[k],
                  }))}
                  onChange={(v) => sortBy(v as SortKey)}
                  trigger={
                    <button
                      type="button"
                      className="inline-flex h-8 items-center gap-2 rounded-md border border-border px-2 text-[13px] transition-colors hover:bg-secondary/70"
                    >
                      <ListOrdered className="size-4 text-muted-foreground" />
                      Trier
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    </button>
                  }
                />
                <CustomSelect
                  value={tagFilter}
                  title="Filtrer par étiquette"
                  options={[{ value: "", label: "Toutes les étiquettes" }, ...allTags]}
                  onChange={(v) => {
                    setTagFilter(v);
                    setSel({ r: 0, c: sel.c });
                  }}
                  trigger={
                    <button
                      type="button"
                      className={cn(
                        "inline-flex h-8 items-center gap-2 rounded-md border px-2 text-[13px] transition-colors hover:bg-secondary/70",
                        tagFilter ? "border-primary/50 text-primary" : "border-border",
                      )}
                    >
                      <Tag className="size-4 text-muted-foreground" />
                      {tagFilter || "Étiquettes"}
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    </button>
                  }
                />
                <Divider />
                <BarButton onClick={() => changeOrder(addPage(pages))}>
                  <Plus className="size-4" /> Nouvelle page
                </BarButton>
                {list && (
                  <>
                    <BarButton
                      onClick={trashList}
                      onBlur={() => setConfirmTrash(false)}
                      danger={confirmTrash}
                    >
                      <Trash2 className="size-4" />
                      {confirmTrash ? "Confirmer la suppression" : "Supprimer la liste"}
                    </BarButton>
                  </>
                )}
                <span className="ml-auto pr-1 text-xs text-muted-foreground max-md:hidden">
                  Clic droit sur une ligne pour la ranger
                </span>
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
                {list
                  ? "Liste vide. Clic droit sur un prospect de « Tous les prospects » › Ajouter à une liste."
                  : "Aucun prospect."}
              </p>
            ) : (
              <table
                className="table-fixed border-separate border-spacing-0 text-[13px]"
                style={{
                  width: TOTAL_W - RAIL_W - CHECK_W - COLUMNS[0].width + railW + checkW + nameW,
                }}
              >
                <colgroup>
                  <col style={{ width: railW }} />
                  <col style={{ width: checkW }} />
                  {COLUMNS.map((c) => (
                    <col key={c.key} style={{ width: c.key === "name" ? nameW : c.width }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-20">
                  <tr style={{ height: HEAD_H }}>
                    <th className={cn(pin, "left-0 z-10 border-b border-border bg-surface")} />
                    <th
                      className={cn(pin, "z-10 border-b border-r border-border bg-surface")}
                      style={isMobile ? undefined : { left: RAIL_W }}
                    >
                      <input
                        type="checkbox"
                        checked={allChecked}
                        aria-label="Tout sélectionner"
                        onChange={toggleAll}
                        className="size-3.5 accent-[var(--primary)]"
                      />
                    </th>
                    {COLUMNS.map((c, i) => (
                      <th
                        key={c.key}
                        className={cn(
                          "border-b border-r border-border bg-surface px-2 text-left text-xs font-medium text-muted-foreground",
                          i === sel.c && "text-foreground",
                          i === 0 && "sticky z-10",
                        )}
                        style={i === 0 ? { left: nameLeft } : undefined}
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
                    .map((it) =>
                      it.kind === "sep"
                        ? separatorRow(it)
                        : it.kind === "empty"
                          ? emptyRow(it)
                          : leadRow(it.lead, it.r, it.page),
                    )}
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
            <SheetTab
              active={active === ALL}
              name={ALL_NAME}
              count={leads.length}
              onClick={() => switchTab(ALL)}
            />
            <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
            <span className="shrink-0 px-1 text-xs text-muted-foreground">Listes</span>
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
                <SheetTab
                  key={t.id}
                  active={t.id === active}
                  name={t.name}
                  count={t.count}
                  onClick={() => switchTab(t.id)}
                  onDoubleClick={() => setNaming({ id: t.id, value: t.name })}
                  dropTarget={!!dragIds && t.id !== active}
                  onDrop={() => {
                    if (dragIds) addToList(t.id, dragIds);
                    setDragIds(null);
                  }}
                />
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

      {ctx && ctxIds.length > 0 && (
        <ContextMenu
          open
          position={ctx}
          onClose={() => setCtx(null)}
          title={
            ctxIds.length > 1
              ? plural(ctxIds.length, "prospect")
              : (byId.get(ctxIds[0]!)?.name ?? "")
          }
          sections={[
            {
              id: "ranger",
              items: [
                {
                  id: "move",
                  label: "Déplacer vers",
                  icon: Layers,
                  onSelect: () => {},
                  children: pageItems(ctxIds),
                },
                {
                  id: "list",
                  label: "Ajouter à une liste",
                  icon: FileSpreadsheet,
                  onSelect: () => {},
                  children: listItems(ctxIds),
                },
                {
                  id: "top",
                  label: "Monter en haut de la page",
                  separatorBefore: true,
                  onSelect: () => moveToEdge(ctxIds, "top"),
                },
                {
                  id: "bottom",
                  label: "Descendre en bas de la page",
                  onSelect: () => moveToEdge(ctxIds, "bottom"),
                },
                ...(list
                  ? [
                      {
                        id: "remove",
                        label: "Retirer de la liste",
                        icon: X,
                        onSelect: () => {
                          leadListActions.remove(list.id, ctxIds);
                          setChecked(new Set());
                        },
                      },
                    ]
                  : []),
              ],
            },
            {
              id: "copy",
              items: [
                {
                  id: "emails",
                  label: "Copier les emails",
                  icon: Copy,
                  onSelect: () => copyEmails(ctxIds),
                },
                {
                  id: "export",
                  label: "Exporter en .csv",
                  icon: Download,
                  onSelect: () => exportCsv(ctxIds),
                },
              ],
            },
          ]}
        />
      )}
    </div>,
    document.body,
  );
}

function SheetTab({
  active,
  name,
  count,
  onClick,
  onDoubleClick,
  dropTarget,
  onDrop,
}: {
  active: boolean;
  name: string;
  count: number;
  onClick: () => void;
  onDoubleClick?: () => void;
  dropTarget?: boolean;
  onDrop?: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      title={onDoubleClick ? "Double-clic pour renommer" : undefined}
      onDragOver={(e) => {
        if (!dropTarget) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop?.();
      }}
      className={cn(
        "shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors",
        active
          ? "bg-background text-foreground shadow-sm ring-1 ring-border"
          : "text-muted-foreground hover:text-foreground",
        dropTarget && "ring-1 ring-dashed ring-primary",
      )}
    >
      {name}
      <span className="ml-2 tabular-nums text-muted-foreground">{count}</span>
    </button>
  );
}

function BarButton({
  onClick,
  onBlur,
  danger,
  label,
  children,
}: {
  onClick: () => void;
  onBlur?: () => void;
  danger?: boolean;
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onBlur={onBlur}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-md px-2 text-[13px] transition-colors",
        danger
          ? "bg-destructive text-destructive-foreground"
          : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** Bouton qui ouvre un menu maison (mêmes entrées que le clic droit). */
function MenuButton({
  icon: Icon,
  label,
  items,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  items: ContextMenuItem[];
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(at ? null : { x: r.left, y: r.bottom + 4 });
        }}
        className="inline-flex h-8 items-center gap-2 rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
      >
        <Icon className="size-4" />
        {label}
        <ChevronDown className="size-3.5" />
      </button>
      {at && (
        <ContextMenu
          open
          position={at}
          onClose={() => setAt(null)}
          width={220}
          sections={[{ id: "items", items }]}
        />
      )}
    </>
  );
}

/** Saisie d'une étiquette avec suggestions dans un menu maison (pas de liste native). */
function TagInput({ tags, onDone }: { tags: string[]; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState("");
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const q = value.trim().toLowerCase();
  const matches = tags.filter((t) => t.toLowerCase().includes(q)).slice(0, 8);

  useLayoutEffect(() => {
    const r = inputRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 180) });
  }, []);

  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };

  return (
    <>
      <input
        ref={inputRef}
        autoFocus
        aria-label="Nouvelle étiquette"
        placeholder="Étiquette"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const n = matches.length;
            if (n) setIndex((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
          } else if (e.key === "Escape") {
            e.preventDefault();
            finish(null);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            finish(matches.length && q && matches[index] ? matches[index]! : value);
          }
        }}
        onBlur={() => finish(value)}
        className="h-7 min-w-24 flex-1 rounded bg-background px-2 text-[13px] outline outline-2 -outline-offset-2 outline-primary"
      />
      {pos &&
        matches.length > 0 &&
        createPortal(
          <div
            role="listbox"
            aria-label="Étiquettes existantes"
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              width: pos.width,
              zIndex: 9999,
            }}
            className="rounded-xl border border-border bg-popover p-1 shadow-float animate-in fade-in-0"
          >
            {matches.map((t, i) => (
              <button
                key={t}
                type="button"
                role="option"
                aria-selected={i === index}
                // mousedown : choisir avant que l'input perde le focus.
                onMouseDown={(e) => {
                  e.preventDefault();
                  finish(t);
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]",
                  i === index ? "bg-surface" : "hover:bg-surface",
                )}
              >
                <span className="size-2.5 rounded-full" style={{ background: tagColor(t) }} />
                {t}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
