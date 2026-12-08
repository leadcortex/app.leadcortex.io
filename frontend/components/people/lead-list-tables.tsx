// frontend/components/people/lead-list-tables.tsx
// Un tableau par liste, empilés sur la page Prospects (la plus récente en haut).
// Chaque liste a un titre repliable (──── Nom › ────) ; ses pages sont séparées par
// une ligne fixe, avec un rond numéroté sur le rail de gauche, et se replient aussi.
// On range un prospect par glisser-déposer ou par clic droit « Déplacer vers ».
// Les pages n'apparaissent pas dans le CSV.

"use client";

import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronRight,
  Download,
  FileSpreadsheet,
  GripVertical,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  X,
} from "@/components/icons";
import {
  CollapsibleRuleHeader,
  PageBadge,
  useCollapsed,
} from "@/components/common/collapsible-rule";
import { ContextMenu } from "@/components/common/context-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/core/utils";
import type { Lead } from "@/lib/data/mock-data";
import { csvFileName, downloadCsv, leadsToCsv } from "@/lib/people/csv";
import {
  addPage,
  flattenPages,
  moveLeads,
  moveLeadsBefore,
  pruneEmptied,
  removePage,
  type ListPage,
} from "@/lib/people/list-layout";
import { stageLabels } from "@/lib/people/preferences";
import { leadListActions, type LeadListView } from "@/lib/people/use-lead-lists";

const DRAG_TYPE = "application/x-sonavit-list-lead";
const COLS = 9;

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
    <div className="space-y-8">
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
  const navigate = useNavigate();
  const [open, setOpen] = useCollapsed(`liste:${list.id}`);
  const [closedPages, setClosedPages] = useState<Set<number>>(new Set());
  const [dragId, setDragId] = useState<string | null>(null);
  const [overPage, setOverPage] = useState<number | null>(null);
  const [naming, setNaming] = useState<{ page: number | null; value: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [ctx, setCtx] = useState<{ x: number; y: number; id: string } | null>(null);

  const all = flattenPages(list.pages);
  const total = all.filter((id) => byId.has(id)).length;
  const multiPage = list.pages.length > 1;
  const layout = (pages: ListPage[]) => void leadListActions.layout(list.id, pages);
  // Un déplacement qui vide une page la retire.
  const move = (after: ListPage[]) => layout(pruneEmptied(list.pages, after));
  const pageOf = (id: string) => list.pages.findIndex((p) => p.leadIds.includes(id));

  const drop = (e: React.DragEvent, apply: (id: string) => ListPage[]) => {
    e.preventDefault();
    e.stopPropagation();
    const id = e.dataTransfer.getData(DRAG_TYPE) || dragId;
    setDragId(null);
    setOverPage(null);
    if (id && all.includes(id)) move(apply(id));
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

  const togglePage = (pi: number) =>
    setClosedPages((prev) => {
      const next = new Set(prev);
      if (next.has(pi)) next.delete(pi);
      else next.add(pi);
      return next;
    });

  const ctxLead = ctx ? byId.get(ctx.id) : undefined;

  return (
    <section>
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
          className="h-8 w-full max-w-sm rounded-md border border-primary bg-background px-2 text-sm font-semibold"
        />
      ) : (
        <CollapsibleRuleHeader
          title={list.name}
          meta={`${total}${multiPage ? ` · ${list.pages.length} pages` : ""}`}
          open={open}
          onToggle={() => setOpen(!open)}
          actions={
            <>
              <HeaderButton onClick={() => layout(addPage(list.pages))} label="Nouvelle page">
                <Plus className="size-4" />
              </HeaderButton>
              <HeaderButton onClick={onOpenSheet} label="Tableur">
                <FileSpreadsheet className="size-4" />
              </HeaderButton>
              <HeaderButton
                onClick={exportCsv}
                label="Exporter .csv"
                disabled={!total}
                className="max-md:hidden"
              >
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
            </>
          }
        />
      )}

      {open &&
        (total === 0 && !multiPage ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 pl-10 text-sm">
            <p className="text-muted-foreground">
              Liste vide. Créez un prospect, ou clic droit sur une ligne de « Tous les prospects ».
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
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[800px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="w-10" />
                  <th className="w-8 border-b border-border" />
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
                  const pageOpen = !closedPages.has(pi);
                  return [
                    multiPage && (
                      <tr
                        key={`sep-${pi}`}
                        onDragOver={(e) => allowDrop(e, pi)}
                        onDragLeave={() => setOverPage(null)}
                        onDrop={(e) => drop(e, (id) => moveLeads(list.pages, [id], pi, 0))}
                        className="group"
                      >
                        <RailCell>
                          <PageBadge n={pi + 1} active={overPage === pi} />
                        </RailCell>
                        <td colSpan={COLS - 1} className="px-1 pb-1 pt-4">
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
                                onClick={() => togglePage(pi)}
                                onDoubleClick={() => setNaming({ page: pi, value: page.name })}
                                aria-expanded={pageOpen}
                                title="Clic : masquer ou afficher · double-clic : nommer"
                                className="group/p inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                              >
                                Page {pi + 1}
                                {page.name && ` · ${page.name}`}
                                <ChevronRight
                                  className={cn(
                                    "size-3.5 transition-transform duration-150",
                                    pageOpen && "rotate-90",
                                  )}
                                />
                              </button>
                            )}
                            {/* La ligne de séparation : fixe, jamais modifiable. */}
                            <div
                              aria-hidden
                              className={cn(
                                "h-0.5 flex-1 rounded-full bg-foreground/20",
                                overPage === pi && "bg-primary",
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
                              className="grid size-6 place-items-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-surface hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ),
                    pageOpen && ids.length === 0 && multiPage && (
                      <tr
                        key={`empty-${pi}`}
                        onDragOver={(e) => allowDrop(e, pi)}
                        onDragLeave={() => setOverPage(null)}
                        onDrop={(e) => drop(e, (id) => moveLeads(list.pages, [id], pi))}
                      >
                        <RailCell />
                        <td
                          colSpan={COLS - 1}
                          className={cn(
                            "px-3 py-3 text-xs text-muted-foreground",
                            overPage === pi && "bg-primary/5",
                          )}
                        >
                          {filtered
                            ? "Aucun prospect ne correspond aux filtres."
                            : "Page vide. Glissez un prospect ici, ou clic droit › Déplacer vers."}
                        </td>
                      </tr>
                    ),
                    ...(pageOpen ? ids : []).map((id) => {
                      const lead = byId.get(id)!;
                      return (
                        <tr
                          key={id}
                          onDragOver={(e) => allowDrop(e, pi)}
                          onDrop={(e) => drop(e, (from) => moveLeadsBefore(list.pages, [from], id))}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setCtx({ x: e.clientX, y: e.clientY, id });
                          }}
                          className={cn(
                            "group transition-colors hover:bg-surface/60",
                            dragId === id && "opacity-40",
                          )}
                        >
                          {multiPage ? <RailCell /> : <td />}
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
                            className={cn(
                              "border-b border-border text-center text-muted-foreground",
                              !filtered && "cursor-grab",
                            )}
                          >
                            {/* Un appui ouvre « Déplacer vers » : au doigt, le glisser marche mal. */}
                            <button
                              type="button"
                              aria-label={`Déplacer ${lead.name}`}
                              title="Appuyer pour déplacer · ou glisser"
                              onClick={(e) => {
                                const r = e.currentTarget.getBoundingClientRect();
                                setCtx({ x: r.right, y: r.top, id });
                              }}
                              className="mx-auto grid size-9 place-items-center rounded-md hover:bg-surface hover:text-foreground"
                            >
                              <GripVertical className="size-4" aria-hidden />
                            </button>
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
                              <span className="ml-2 text-xs text-muted-foreground">
                                {lead.title}
                              </span>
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
        ))}

      {ctx && ctxLead && (
        <ContextMenu
          open
          position={{ x: ctx.x, y: ctx.y }}
          onClose={() => setCtx(null)}
          title={ctxLead.name}
          sections={[
            {
              id: "open",
              items: [
                {
                  id: "open",
                  label: "Ouvrir la fiche",
                  icon: UserRound,
                  onSelect: () => navigate({ to: "/app/people/$id", params: { id: ctx.id } }),
                },
              ],
            },
            {
              id: "move",
              items: [
                {
                  id: "move",
                  label: "Déplacer vers",
                  icon: Layers,
                  disabled: filtered,
                  onSelect: () => {},
                  children: [
                    ...list.pages.map((p, i) => ({
                      id: `p-${i}`,
                      label: `Page ${i + 1}${p.name ? ` · ${p.name}` : ""}`,
                      disabled: pageOf(ctx.id) === i,
                      onSelect: () => move(moveLeads(list.pages, [ctx.id], i)),
                    })),
                    {
                      id: "p-new",
                      label: "Nouvelle page",
                      icon: Plus,
                      separatorBefore: true,
                      onSelect: () => {
                        const pages = addPage(list.pages);
                        move(moveLeads(pages, [ctx.id], pages.length - 1));
                      },
                    },
                  ],
                },
                {
                  id: "remove",
                  label: "Retirer de la liste",
                  icon: X,
                  onSelect: () => leadListActions.remove(list.id, [ctx.id]),
                },
              ],
            },
          ]}
        />
      )}
    </section>
  );
}

/** Colonne du rail : un trait vertical continu, un rond sur chaque séparateur. */
function RailCell({ children }: { children?: React.ReactNode }) {
  return (
    <td className="relative w-10 p-0 align-middle">
      <span
        aria-hidden
        className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-foreground/25"
      />
      {children && <span className="relative flex justify-center pt-3">{children}</span>}
    </td>
  );
}

function HeaderButton({
  onClick,
  label,
  disabled,
  className,
  children,
}: {
  onClick: () => void;
  label: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground disabled:opacity-40",
        className,
      )}
    >
      {children}
      <span className="max-lg:hidden">{label}</span>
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
