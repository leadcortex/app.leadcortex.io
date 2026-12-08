// frontend/components/people/lead-list-tables.tsx
// Un tableau par liste, empilés sur la page Prospects (la plus récente en haut).
// Chaque tableau est découpé en pages par une ligne fixe ; on glisse les prospects
// d'une page à l'autre. Les pages n'apparaissent pas dans le CSV.

"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Download,
  FileSpreadsheet,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/core/utils";
import type { Lead } from "@/lib/data/mock-data";
import { csvFileName, downloadCsv, leadsToCsv } from "@/lib/people/csv";
import {
  addPage,
  flattenPages,
  moveLead,
  moveLeadBefore,
  removePage,
  type ListPage,
} from "@/lib/people/list-layout";
import { stageLabels } from "@/lib/people/preferences";
import { leadListActions, type LeadListView } from "@/lib/people/use-lead-lists";

const DRAG_TYPE = "application/x-sonavit-list-lead";

export function LeadListTables({
  lists,
  byId,
  visible,
  filtered,
  onOpenSheet,
}: {
  lists: LeadListView[];
  byId: Map<string, Lead>;
  /** Prospects qui passent les filtres et la recherche. */
  visible: Set<string>;
  /** Un filtre est actif : le glisser-déposer est coupé (l'ordre affiché serait partiel). */
  filtered: boolean;
  onOpenSheet: (listId: string) => void;
}) {
  return (
    <div className="space-y-6">
      {lists.map((list) => (
        <ListTable
          key={list.id}
          list={list}
          byId={byId}
          visible={visible}
          filtered={filtered}
          onOpenSheet={() => onOpenSheet(list.id)}
        />
      ))}
    </div>
  );
}

function ListTable({
  list,
  byId,
  visible,
  filtered,
  onOpenSheet,
}: {
  list: LeadListView;
  byId: Map<string, Lead>;
  visible: Set<string>;
  filtered: boolean;
  onOpenSheet: () => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overPage, setOverPage] = useState<number | null>(null);
  const [naming, setNaming] = useState<{ page: number | null; value: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);

  const all = flattenPages(list.pages);
  const total = all.filter((id) => byId.has(id)).length;
  const multiPage = list.pages.length > 1;
  const layout = (pages: ListPage[]) => void leadListActions.layout(list.id, pages);

  const drop = (e: React.DragEvent, apply: (id: string) => ListPage[]) => {
    e.preventDefault();
    e.stopPropagation();
    const id = e.dataTransfer.getData(DRAG_TYPE) || dragId;
    setDragId(null);
    setOverPage(null);
    if (id && all.includes(id)) layout(apply(id));
  };
  const allowDrop = (e: React.DragEvent, page: number) => {
    if (!dragId) return;
    e.preventDefault();
    setOverPage(page);
  };

  const saveName = () => {
    if (!naming) return;
    const value = naming.value.trim().slice(0, naming.page === null ? 80 : 40);
    setNaming(null);
    if (naming.page === null) {
      if (value && value !== list.name) leadListActions.rename(list.id, value);
    } else if (value !== list.pages[naming.page]?.name) {
      layout(list.pages.map((p, i) => (i === naming.page ? { ...p, name: value } : p)));
    }
  };

  const exportCsv = () => {
    const rows = all.map((id) => byId.get(id)).filter((l): l is Lead => !!l);
    downloadCsv(csvFileName(list.name), leadsToCsv(rows));
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-background">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        {naming?.page === null ? (
          <input
            autoFocus
            aria-label="Nom de la liste"
            value={naming.value}
            maxLength={80}
            onChange={(e) => setNaming({ page: null, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveName();
              if (e.key === "Escape") setNaming(null);
            }}
            onBlur={saveName}
            className="h-8 min-w-0 flex-1 rounded-md border border-primary bg-background px-2 text-sm font-semibold"
          />
        ) : (
          <h2
            className="min-w-0 truncate text-sm font-semibold"
            onDoubleClick={() => setNaming({ page: null, value: list.name })}
            title="Double-clic pour renommer"
          >
            {list.name}
          </h2>
        )}
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {total} prospect{total > 1 ? "s" : ""}
          {multiPage && ` · ${list.pages.length} pages`}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <HeaderButton onClick={() => layout(addPage(list.pages))} label="Nouvelle page">
            <Plus className="size-4" />
          </HeaderButton>
          <HeaderButton onClick={onOpenSheet} label="Tableur">
            <FileSpreadsheet className="size-4" />
          </HeaderButton>
          <HeaderButton onClick={exportCsv} label="Exporter .csv" disabled={!total}>
            <Download className="size-4" />
          </HeaderButton>
          <Popover
            open={menuOpen}
            onOpenChange={(o) => {
              setMenuOpen(o);
              if (!o) setConfirmTrash(false);
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Autres actions pour ${list.name}`}
                className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
              >
                <MoreHorizontal className="size-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 p-1">
              <MenuItem
                onClick={() => {
                  setMenuOpen(false);
                  setNaming({ page: null, value: list.name });
                }}
              >
                <Pencil className="size-4" /> Renommer la liste
              </MenuItem>
              <MenuItem
                danger
                onClick={() => {
                  if (!confirmTrash) return setConfirmTrash(true);
                  setMenuOpen(false);
                  leadListActions.trash(list.id);
                }}
              >
                <Trash2 className="size-4" />
                {confirmTrash ? "Confirmer la suppression" : "Supprimer la liste"}
              </MenuItem>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      {total === 0 && !multiPage ? (
        <div className="flex flex-col items-start gap-3 px-4 py-6 text-sm">
          <p className="text-muted-foreground">
            Liste vide. Créez un prospect pour l'y ranger, ou ajoutez-en depuis « Tous les prospects
            » (clic droit sur une ligne).
          </p>
          <Link
            to="/app/people/new"
            search={{ list: list.id }}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium transition-colors hover:bg-surface"
          >
            <Plus className="size-4" /> Créer un prospect
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="w-10 border-b border-border" />
                <th className="border-b border-border px-3 py-2 font-medium">Nom</th>
                <th className="border-b border-border px-3 py-2 font-medium">Entreprise</th>
                <th className="border-b border-border px-3 py-2 font-medium">Email</th>
                <th className="border-b border-border px-3 py-2 font-medium">Étape</th>
                <th className="border-b border-border px-3 py-2 text-right font-medium">Score</th>
                <th className="border-b border-border px-3 py-2 font-medium">Étiquettes</th>
                <th className="w-10 border-b border-border" />
              </tr>
            </thead>
            <tbody>
              {list.pages.map((page, pi) => {
                const ids = page.leadIds.filter((id) => byId.has(id) && visible.has(id));
                return [
                  multiPage && (
                    <tr
                      key={`sep-${pi}`}
                      onDragOver={(e) => allowDrop(e, pi)}
                      onDragLeave={() => setOverPage(null)}
                      onDrop={(e) => drop(e, (id) => moveLead(list.pages, id, pi, 0))}
                      className="group"
                    >
                      <td colSpan={8} className="px-3 pb-1 pt-4">
                        <div className="flex items-center gap-3">
                          {naming?.page === pi ? (
                            <input
                              autoFocus
                              aria-label="Nom de la page"
                              placeholder={`Page ${pi + 1}`}
                              value={naming.value}
                              maxLength={40}
                              onChange={(e) => setNaming({ page: pi, value: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") saveName();
                                if (e.key === "Escape") setNaming(null);
                              }}
                              onBlur={saveName}
                              className="h-7 w-48 rounded-md border border-primary bg-background px-2 text-xs"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setNaming({ page: pi, value: page.name })}
                              title="Nommer la page"
                              className="shrink-0 text-xs font-medium text-muted-foreground hover:text-foreground"
                            >
                              Page {pi + 1}
                              {page.name && ` · ${page.name}`}
                            </button>
                          )}
                          {/* La ligne de séparation : fixe, jamais modifiable. */}
                          <div
                            aria-hidden
                            className={cn(
                              "h-0.5 flex-1 rounded-full bg-foreground/20",
                              overPage === pi && "h-0.5 bg-primary",
                            )}
                          />
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {page.leadIds.length}
                          </span>
                          <button
                            type="button"
                            aria-label={`Supprimer la page ${pi + 1}`}
                            title="Supprimer la page (ses prospects restent dans la liste)"
                            onClick={() => layout(removePage(list.pages, pi))}
                            className="grid size-6 place-items-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-surface hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ),
                  ids.length === 0 && multiPage && (
                    <tr
                      key={`empty-${pi}`}
                      onDragOver={(e) => allowDrop(e, pi)}
                      onDragLeave={() => setOverPage(null)}
                      onDrop={(e) => drop(e, (id) => moveLead(list.pages, id, pi))}
                    >
                      <td
                        colSpan={8}
                        className={cn(
                          "px-3 py-3 text-xs text-muted-foreground",
                          overPage === pi && "bg-primary/5",
                        )}
                      >
                        {filtered
                          ? "Aucun prospect ne correspond aux filtres."
                          : "Page vide. Glissez des prospects ici."}
                      </td>
                    </tr>
                  ),
                  ...ids.map((id) => {
                    const lead = byId.get(id)!;
                    return (
                      <tr
                        key={id}
                        onDragOver={(e) => allowDrop(e, pi)}
                        onDrop={(e) => drop(e, (from) => moveLeadBefore(list.pages, from, id))}
                        className={cn(
                          "group transition-colors hover:bg-surface/60",
                          dragId === id && "opacity-40",
                        )}
                      >
                        <td
                          draggable={!filtered}
                          onDragStart={(e) => {
                            e.dataTransfer.setData(DRAG_TYPE, id);
                            e.dataTransfer.effectAllowed = "move";
                            setDragId(id);
                          }}
                          onDragEnd={() => {
                            setDragId(null);
                            setOverPage(null);
                          }}
                          title={
                            filtered ? "Retirez les filtres pour déplacer" : "Glisser pour déplacer"
                          }
                          className={cn(
                            "border-b border-border text-center text-muted-foreground",
                            !filtered && "cursor-grab",
                          )}
                        >
                          <GripVertical className="mx-auto size-4" aria-hidden />
                        </td>
                        <td className="h-11 border-b border-border px-3">
                          <Link
                            to="/app/people/$id"
                            params={{ id }}
                            className="font-medium hover:underline"
                          >
                            {lead.name}
                          </Link>
                          {lead.title && (
                            <span className="ml-2 text-xs text-muted-foreground">{lead.title}</span>
                          )}
                        </td>
                        <td className="border-b border-border px-3">{lead.company}</td>
                        <td className="max-w-[220px] truncate border-b border-border px-3 text-muted-foreground">
                          {lead.email}
                        </td>
                        <td className="border-b border-border px-3">
                          {stageLabels[lead.stage ?? "new"]}
                        </td>
                        <td className="border-b border-border px-3 text-right tabular-nums">
                          {lead.score ?? ""}
                        </td>
                        <td className="border-b border-border px-3 text-xs text-muted-foreground">
                          {(lead.tags ?? []).join(" · ")}
                        </td>
                        <td className="border-b border-border pr-2 text-right">
                          <button
                            type="button"
                            aria-label={`Retirer ${lead.name} de la liste`}
                            title="Retirer de la liste"
                            onClick={() => leadListActions.remove(list.id, [id])}
                            className="grid size-7 place-items-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-surface hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
                          >
                            <X className="size-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  }),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function HeaderButton({
  onClick,
  label,
  disabled,
  children,
}: {
  onClick: () => void;
  label: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-8 items-center gap-2 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground disabled:opacity-40"
    >
      {children}
      <span className="max-md:hidden">{label}</span>
    </button>
  );
}

function MenuItem({
  onClick,
  danger,
  children,
}: {
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-surface",
        danger && "text-destructive",
      )}
    >
      {children}
    </button>
  );
}
