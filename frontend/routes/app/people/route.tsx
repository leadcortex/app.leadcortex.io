// frontend/routes/app/people/route.tsx

import { createFileRoute, Link, Outlet, useRouterState, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/ui-primitives";
import {
  Bookmark,
  Building2,
  CheckSquare,
  FileSpreadsheet,
  Layers,
  ChevronDown,
  Download,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Redo2,
  Search,
  Send,
  Settings,
  Trash2,
  Upload,
  BellRing,
  Undo2,
  Users,
  X,
  Eye,
  EyeOff,
} from "@/components/icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAppStore } from "@/lib/state/store";
import { EmptyState } from "@/components/common/empty-state";
import { TableViewSkeleton } from "@/components/skeletons";
import { KnownPeopleExplorer } from "@/components/discovery/known-people";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ScoreStepper } from "@/components/ui/score-stepper";
import { FilterGrid } from "@/components/common/filter-grid";
import { useIsMobile } from "@/hooks/use-mobile";
import { useContextMenu } from "@/hooks/use-context-menu";
import { useDockHeight, useFadeBeforeOverlap } from "@/hooks/use-scroll-dock";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { ContextMenu } from "@/components/common/context-menu";
import { MobilePageHeader } from "@/components/mobile/mobile-page-header";
import { MobileEmptyState } from "@/components/mobile/mobile-empty-state";
import { MobileStickyBar } from "@/components/mobile/mobile-sticky-bar";
import { MobileActionSheet } from "@/components/mobile/mobile-action-sheet";
import { MobileConfirmDialog } from "@/components/mobile/mobile-confirm-dialog";
import { MobileSheet } from "@/components/ui/mobile-sheet";
import { MobileSelectSheet } from "@/components/mobile/mobile-select-sheet";
import {
  industries,
  readPeoplePreferences,
  stageLabels,
  stages,
  syncAutoHideKnownPeople,
  writePeoplePreferences,
  type PeoplePreferences,
} from "@/lib/people/preferences";
import {
  FilterDropdown,
  MobileFilterSheetLocal,
  PageSizeSelect,
} from "@/components/people/people-filters";
import {
  PeopleSettingsPanel,
  SettingsMenu,
  buildLeadContextMenu,
} from "@/components/people/people-shared";
import { CollapsibleSection, PageRail } from "@/components/common/collapsible-rule";
import {
  addPage,
  applyGlobalPages,
  globalPages,
  moveLeads,
  moveLeadsBefore,
  pruneEmptied,
  type ListPage,
} from "@/lib/people/list-layout";
import { EnrollDialog } from "@/components/sequences/enroll-dialog";
import { ImportLeadsDialog } from "@/components/people/import-leads-dialog";
import { TrashDialog } from "@/components/people/trash-dialog";
import { LeadSheetDialog } from "@/components/people/lead-sheet-dialog";
import { LeadListTables } from "@/components/people/lead-list-tables";
import { leadListActions, reloadLeadLists, useLeadLists } from "@/lib/people/use-lead-lists";
import { errorMessage, serverLeadsLayout } from "@/lib/people/lead-sync";
import { downloadCsv, leadsToCsv } from "@/lib/people/csv";
import { isDueForFollowUp } from "@/lib/people/follow-up";
import type { Lead } from "@/lib/data/mock-data";
import {
  PeopleSearchDropdown,
  useFuzzyLeadSearch,
} from "@/components/people/people-search-dropdown";
import { CARDS_PER_ROW, CARDS_PER_ROW_MOBILE, CardsView } from "@/components/people/people-cards";
import { MobileNotificationStack } from "@/components/people/people-mobile";
import { getPeopleColumns } from "@/components/people/people-columns";
import DataTable, { type Column } from "@/components/common/data-table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AutoScrollOnDrag, ScrollbarStyles } from "@/components/people/people-table-layout";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/people")({
  head: () => ({ meta: [{ title: "Prospects · Sonavit" }] }),
  pendingComponent: () => (
    <TableViewSkeleton
      label="Chargement des prospects"
      kpis={4}
      kpiVariant="stat"
      rows={10}
      columns={6}
      filters={4}
      comfortable
    />
  ),
  component: PeoplePage,
});

// Annuler / rétablir une suppression : identifiants mis à la corbeille ou restaurés.
type UndoItem = { ids: string[]; count: number };

function PeoplePage() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const isIndexRoute = pathname === "/app/people" || pathname === "/app/people/";
  if (!isIndexRoute) return <Outlet />;
  return <PeopleListContent />;
}

function PeopleListContent() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const store = useAppStore();
  const {
    leads,
    leadsStatus,
    loadLeads,
    toggleLeadSaved,
    updateLead,
    addActivity,
    trashLeads,
    restoreLeads,
    bulkUpdateLeads,
    setLeads,
    hydrated,
  } = store;
  const [importOpen, setImportOpen] = useState(false);
  const [sequenceIds, setSequenceIds] = useState<string[] | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  // Tableur ouvert : `null` = fermé, sinon l'onglet à afficher ("all" ou l'id d'une liste).
  const [sheetTab, setSheetTab] = useState<string | null>(null);
  const lists = useLeadLists();
  useEffect(() => {
    void reloadLeadLists();
  }, []);
  const createList = async () => {
    const created = await leadListActions.create(`Liste ${(lists?.length ?? 0) + 1}`);
    if (created) {
      toast.success(`« ${created.name} » créée en haut de la page`, {
        description: "Double-cliquez sur son nom pour la renommer.",
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const [followUpOnly, setFollowUpOnly] = useState(false);
  const dueCount = useMemo(() => leads.filter((l) => isDueForFollowUp(l)).length, [leads]);

  const [prefs, setPrefs] = useState<PeoplePreferences>(() => readPeoplePreferences());
  const updatePrefs = useCallback((patch: Partial<PeoplePreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writePeoplePreferences(next);
      return next;
    });
  }, []);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [searchActiveIndex, setSearchActiveIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [undoStack, setUndoStack] = useState<UndoItem[]>([]);
  const [redoStack, setRedoStack] = useState<UndoItem[]>([]);
  const [deleteConfirm, setDeleteConfirm] = useState<{ ids: string[] } | null>(null);
  const [mobileActions, setMobileActions] = useState<{ ids: string[] } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);

  const ctx = useContextMenu<{ id: string; multi: boolean }>({
    onBeforeOpen: (payload) => {
      if (!payload.multi) {
        setSelectedIds(new Set([payload.id]));
      }
    },
  });

  const filtered = useMemo(() => {
    const result = leads
      .filter((l) => (prefs.industry === "Tous" ? true : l.industry === prefs.industry))
      .filter((l) => (prefs.stage === "Tous" ? true : l.stage === prefs.stage))
      .filter((l) => (l.score ?? 0) >= prefs.minScore)
      .filter((l) => !followUpOnly || isDueForFollowUp(l));

    // Ordre enregistré (manuel) ; le tri se fait dans le Tableur, avec Ctrl+Z.
    return result;
  }, [leads, prefs.industry, prefs.stage, prefs.minScore, followUpOnly]);

  const searched = useMemo(() => {
    if (!searchQuery.trim()) return filtered;
    const q = searchQuery.toLowerCase().trim();
    return filtered.filter(
      (l) =>
        l.name?.toLowerCase().includes(q) ||
        l.company?.toLowerCase().includes(q) ||
        l.title?.toLowerCase().includes(q) ||
        l.email?.toLowerCase().includes(q),
    );
  }, [filtered, searchQuery]);

  // Tableaux des listes : mêmes filtres et même recherche que « Tous les prospects ».
  const leadsById = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const visibleIds = useMemo(() => new Set(searched.map((l) => l.id)), [searched]);
  const filtersActive = searched.length !== leads.length;

  // Pages de « Tous les prospects » : la vraie disposition, la même que dans le Tableur.
  // Tant qu'aucune page n'est rangée, elles suivent « Lignes par page ».
  const customPages = useMemo(() => leads.some((l) => (l.page ?? 0) > 0), [leads]);
  const allPages = useMemo(() => globalPages(leads, prefs.pageSize), [leads, prefs.pageSize]);
  const pageSizeShown = isMobile ? 10 : prefs.pageSize;
  const tablePages = useMemo(() => {
    if (!customPages) {
      const out: Lead[][] = [];
      for (let i = 0; i < searched.length; i += pageSizeShown)
        out.push(searched.slice(i, i + pageSizeShown));
      return out;
    }
    return allPages
      .map((p) => p.leadIds.filter((id) => visibleIds.has(id)).map((id) => leadsById.get(id)!))
      .filter((p) => p.length > 0);
  }, [customPages, allPages, searched, visibleIds, leadsById, pageSizeShown]);
  const [tablePage, setTablePage] = useState(0);
  const shownPage = Math.min(tablePage, Math.max(0, tablePages.length - 1));

  const commitPages = useCallback(
    (pages: ListPage[]) => {
      const before = leads;
      setLeads(applyGlobalPages(leads, pages));
      const filled = pages.filter((p) => p.leadIds.length).map((p) => p.leadIds);
      serverLeadsLayout(filled.length ? filled : [[]]).catch((error) => {
        setLeads(before);
        toast.error(errorMessage(error));
      });
    },
    [leads, setLeads],
  );

  /** Déplace des prospects vers une page (`page` = nombre de pages : nouvelle page). */
  const moveToPage = useCallback(
    (ids: string[], page: number) => {
      const pages = page >= allPages.length ? addPage(allPages) : allPages;
      const to = Math.min(page, pages.length - 1);
      const after = pruneEmptied(pages, moveLeads(pages, ids, to));
      commitPages(after);
      // Numéro réel : une page vidée par le déplacement a pu disparaître.
      const landed = Math.max(
        0,
        after.findIndex((p) => p.leadIds.includes(ids[0]!)),
      );
      setTablePage(landed);
      toast.success(
        `${ids.length > 1 ? `${ids.length} prospects déplacés` : "Prospect déplacé"} en page ${landed + 1}`,
      );
    },
    [allPages, commitPages],
  );

  const searchResults = useFuzzyLeadSearch(searchQuery, leads);

  useEffect(() => {
    setSearchActiveIndex(0);
  }, [searchQuery]);

  const closeSearchDropdown = useCallback(() => {
    setSearchDropdownOpen(false);
  }, []);

  const handleSelectSearchResult = useCallback(
    (lead: any) => {
      setSearchDropdownOpen(false);
      setSearchQuery("");
      navigate({ to: "/app/people/$id", params: { id: lead.id } });
    },
    [navigate],
  );

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (!searchDropdownOpen || searchResults.length === 0) {
        if (e.key === "Escape") setSearchDropdownOpen(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSearchActiveIndex((i) => Math.min(i + 1, searchResults.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSearchActiveIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const hit = searchResults[searchActiveIndex];
        if (hit) handleSelectSearchResult(hit.lead);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setSearchDropdownOpen(false);
      }
    },
    [searchDropdownOpen, searchResults, searchActiveIndex, handleSelectSearchResult],
  );

  const prevLeadCountRef = useRef<number>(leads.length);
  useEffect(() => {
    if (!hydrated) return;
    const prev = prevLeadCountRef.current;
    const current = leads.length;
    prevLeadCountRef.current = current;

    const freshPrefs = readPeoplePreferences();
    const result = syncAutoHideKnownPeople(prev, current, freshPrefs);

    if (result.patch) {
      const next = { ...freshPrefs, ...result.patch };
      writePeoplePreferences(next);
      setPrefs(next);

      if (result.justHidden) {
        toast.info("Suggestion de prospects masquée", {
          description: `Vous avez ${current} prospects. Pour la réafficher : Paramètres d'affichage.`,
          duration: 6000,
        });
      }
    }
  }, [leads.length, hydrated]);

  const doUndo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((stack) => stack.slice(0, -1));
    const restored = await restoreLeads(last.ids);
    if (restored.length === 0) return;
    setRedoStack((r) => [...r, last]);
    toast.success(
      `${restored.length} prospect${restored.length > 1 ? "s" : ""} restauré${restored.length > 1 ? "s" : ""}`,
    );
  }, [undoStack, restoreLeads]);

  const doRedo = useCallback(async () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((stack) => stack.slice(0, -1));
    const ids = await trashLeads(last.ids);
    if (ids.length === 0) return;
    setUndoStack((u) => [...u, last]);
    toast.success(
      `${ids.length} prospect${ids.length > 1 ? "s" : ""} supprimé${ids.length > 1 ? "s" : ""}`,
    );
  }, [redoStack, trashLeads]);

  const askDelete = useCallback((ids: string[]) => {
    if (ids.length === 0) {
      toast.error("Aucun prospect sélectionné");
      return;
    }
    setDeleteConfirm({ ids });
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!deleteConfirm) return;
    setSelectedIds(new Set());
    setDeleteConfirm(null);
    setMobileActions(null);
    const ids = await trashLeads(deleteConfirm.ids);
    if (ids.length === 0) return;
    const item = { ids, count: ids.length };
    setUndoStack((s) => [...s, item]);
    setRedoStack([]);
    addActivity("Prospects supprimés", `${ids.length} prospect(s)`);
    toast.success(`${ids.length} prospect${ids.length > 1 ? "s" : ""} mis à la corbeille`, {
      action: {
        label: "Annuler",
        onClick: () => {
          setUndoStack((s) => s.filter((x) => x !== item));
          void restoreLeads(ids);
        },
      },
    });
  }, [deleteConfirm, trashLeads, restoreLeads, addActivity]);

  const bulkExport = useCallback(
    (ids?: string[]) => {
      const pick = ids ?? (selectedIds.size ? Array.from(selectedIds) : null);
      const rows: Lead[] = pick ? leads.filter((l) => pick.includes(l.id)) : searched;
      if (rows.length === 0) return toast.error("Aucun prospect à exporter");
      const date = new Date().toISOString().slice(0, 10);
      downloadCsv(`prospects-${date}.csv`, leadsToCsv(rows));
      toast.success(
        `${rows.length} prospect${rows.length > 1 ? "s" : ""} exporté${rows.length > 1 ? "s" : ""}`,
      );
      addActivity("Export", `${rows.length} prospects exportés`);
    },
    [selectedIds, leads, searched, addActivity],
  );

  const bulkSave = useCallback(async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    try {
      await bulkUpdateLeads(ids, { saved: true });
      toast.success(`${ids.length} prospect${ids.length > 1 ? "s" : ""} en favoris`);
      setSelectedIds(new Set());
    } catch {
      // Erreur déjà affichée par le store.
    }
  }, [selectedIds, bulkUpdateLeads]);

  const bulkStage = useCallback(
    async (stage: NonNullable<Lead["stage"]>, ids = Array.from(selectedIds)) => {
      if (ids.length === 0) return;
      try {
        await bulkUpdateLeads(ids, { stage });
        toast.success(
          `Étape « ${stageLabels[stage] ?? stage} » appliquée à ${ids.length} prospect(s)`,
        );
      } catch {
        // Erreur déjà affichée par le store.
      }
    },
    [selectedIds, bulkUpdateLeads],
  );

  const toggleSelectRow = useCallback((id: string, sel: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (sel) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const reorderLeads = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      // La sélection se déplace d'un bloc quand la ligne tirée en fait partie.
      const ids = selectedIds.has(fromId) && selectedIds.size > 1 ? [...selectedIds] : [fromId];
      commitPages(pruneEmptied(allPages, moveLeadsBefore(allPages, ids, toId)));
    },
    [allPages, commitPages, selectedIds],
  );

  const bindContext = useCallback(
    (payload: { id: string }) => {
      const multi = selectedIds.has(payload.id) && selectedIds.size > 1;
      // Sur mobile, pas de menu contextuel à l'appui long : il ferait doublon
      // avec les cases à cocher et la barre d'actions de sélection.
      return ctx.bind({ id: payload.id, multi }, { disabled: isMobile });
    },
    [ctx, selectedIds, isMobile],
  );

  useKeyboardShortcuts([
    { key: "z", mod: true, handler: () => void doUndo() },
    { key: "y", mod: true, handler: () => void doRedo() },
  ]);

  const columns: Column<(typeof leads)[number]>[] = useMemo(
    () => getPeopleColumns(prefs, {}, toggleLeadSaved),
    [toggleLeadSaved, prefs],
  );

  const contextMenuNode = useMemo(() => {
    if (!ctx.state) return null;
    const { id, multi } = ctx.state.payload;
    const lead = leads.find((l) => l.id === id);
    if (!lead) return null;
    const count = multi ? selectedIds.size : 1;

    return (
      <ContextMenu
        open
        position={{ x: ctx.state.x, y: ctx.state.y }}
        onClose={ctx.close}
        title={multi ? `${count} éléments` : lead.name}
        sections={buildLeadContextMenu({
          onOpen: () => navigate({ to: "/app/people/$id", params: { id } }),
          onEmail: () => {
            if (lead.email) window.location.href = `mailto:${encodeURIComponent(lead.email)}`;
          },
          onCall: () => {
            if (lead.phone) window.location.href = `tel:${lead.phone.replace(/[^\d+]/g, "")}`;
          },
          onSave: () => {
            toggleLeadSaved(id);
            toast.success(lead.saved ? "Retiré des favoris" : "Ajouté aux favoris");
          },
          onCopyEmail: () => {
            if (!lead.email) return toast.error("Aucun email");
            navigator.clipboard?.writeText(lead.email);
            toast.success("Email copié");
          },
          onSequence: () => setSequenceIds(multi ? Array.from(selectedIds) : [id]),
          onExport: () => bulkExport(multi ? Array.from(selectedIds) : [id]),
          onDelete: () => askDelete(multi ? Array.from(selectedIds) : [id]),
          isSaved: !!lead.saved,
          hasEmail: !!lead.email,
          hasPhone: !!lead.phone,
          selectionCount: count,
          lists: lists ?? [],
          onAddToList: (listId) =>
            leadListActions.add(listId, multi ? Array.from(selectedIds) : [id]),
          onNewList: async () => {
            const ids = multi ? Array.from(selectedIds) : [id];
            const created = await leadListActions.create(`Liste ${(lists?.length ?? 0) + 1}`);
            if (created) {
              await leadListActions.add(created.id, ids);
              toast.success(`« ${created.name} » créée en haut de la page`);
            }
          },
          pageCount: allPages.length,
          currentPage: allPages.findIndex((p) => p.leadIds.includes(id)),
          onMoveToPage: (page) => moveToPage(multi ? Array.from(selectedIds) : [id], page),
        })}
      />
    );
  }, [
    ctx.state,
    ctx.close,
    leads,
    selectedIds,
    navigate,
    toggleLeadSaved,
    bulkExport,
    askDelete,
    lists,
    allPages,
    moveToPage,
  ]);

  const searchDropdownNode = (
    <PeopleSearchDropdown
      open={searchDropdownOpen && searchQuery.trim().length > 0}
      query={searchQuery}
      inputElRef={searchInputRef}
      leads={leads}
      results={searchResults}
      activeIndex={searchActiveIndex}
      onActiveChange={setSearchActiveIndex}
      onSelect={handleSelectSearchResult}
      onClose={closeSearchDropdown}
    />
  );

  const hasItems = leads.length > 0;
  const savedCount = leads.filter((l) => l.saved).length;

  const tableDockActive = !isMobile && hasItems && prefs.view === "table";
  const tableDockRef = useRef<HTMLDivElement>(null);
  const floatingActionsRef = useRef<HTMLDivElement>(null);
  const tableDockHeight = useDockHeight(tableDockRef, { active: tableDockActive });
  const tableDockMaxHeight: string | number =
    tableDockHeight === undefined ? "calc(100dvh - 180px)" : tableDockHeight;
  useFadeBeforeOverlap(floatingActionsRef, tableDockRef, { active: tableDockActive });

  const dialogs = (
    <>
      <ImportLeadsDialog open={importOpen} onOpenChange={setImportOpen} />
      <EnrollDialog
        open={sequenceIds !== null}
        onOpenChange={(o) => !o && setSequenceIds(null)}
        prospectIds={sequenceIds ?? []}
      />
      <TrashDialog open={trashOpen} onOpenChange={setTrashOpen} />
      {sheetTab && (
        <LeadSheetDialog
          initialTab={sheetTab}
          pageSize={prefs.pageSize}
          onClose={() => {
            setSheetTab(null);
            void reloadLeadLists();
          }}
        />
      )}
    </>
  );

  if (!hasItems && (leadsStatus === "loading" || leadsStatus === "idle")) {
    return (
      <TableViewSkeleton
        label="Chargement des prospects"
        kpis={0}
        rows={8}
        columns={6}
        filters={4}
        comfortable
      />
    );
  }

  if (leadsStatus === "error") {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <p className="text-sm">Impossible de charger vos prospects.</p>
        <button
          type="button"
          onClick={() => void loadLeads()}
          className="mt-4 rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface"
        >
          Réessayer
        </button>
      </div>
    );
  }

  const followUpToggle = dueCount > 0 && (
    <button
      type="button"
      onClick={() => setFollowUpOnly((v) => !v)}
      aria-pressed={followUpOnly}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-xs md:text-sm transition-colors",
        followUpOnly
          ? "border-primary bg-primary/10 text-primary"
          : "border-border bg-background hover:bg-surface",
      )}
    >
      <BellRing className="size-4" />À relancer
      <span className="tabular-nums">{dueCount}</span>
    </button>
  );

  if (isMobile) {
    const activeFilterCount =
      (prefs.industry !== "Tous" ? 1 : 0) +
      (prefs.minScore > 0 ? 1 : 0) +
      (prefs.stage !== "Tous" ? 1 : 0);

    return (
      <>
        <ScrollbarStyles />
        <div className="sticky top-2 z-30 flex justify-end items-center gap-2 px-4 pointer-events-none -mb-10">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSettingsOpen(true)}
              aria-label="Préférences"
              className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground shadow-[0_8px_24px_-8px_color-mix(in_oklab,var(--foreground)_25%,transparent)] active:bg-surface"
            >
              <Settings className="size-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => navigate({ to: "/app/people/new" })}
              aria-label="Ajouter un prospect"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_8px_24px_-8px_color-mix(in_oklab,var(--primary)_35%,transparent)] active:opacity-90"
            >
              <Plus className="size-4" strokeWidth={2.2} />
            </button>
          </div>
        </div>

        <MobilePageHeader
          title="Prospects"
          subtitle={
            hasItems
              ? `${filtered.length} sur ${leads.length} · ${savedCount} favoris`
              : "Aucun prospect"
          }
          actions={
            <>
              <MobileSelectSheet
                value={prefs.stage}
                onChange={(v) => updatePrefs({ stage: v })}
                options={stages.map((s) =>
                  s === "Tous" ? "Toutes les étapes" : (stageLabels[s] ?? s),
                )}
                placeholder="Toutes les étapes"
                title="Filtrer par étape"
              />
              {followUpToggle}
              {hasItems && (
                <Link
                  to="/app/people/signals"
                  className="inline-flex h-10 shrink-0 items-center rounded-full border border-border bg-background px-3 text-[13px] font-medium transition-colors active:bg-surface"
                >
                  Pourquoi maintenant
                </Link>
              )}
              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-medium transition-colors active:bg-surface"
              >
                <span>Filtres</span>
                {activeFilterCount > 0 && (
                  <span className="ml-0.5 grid size-4 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </>
          }
          titleRowClassName="pr-24"
        />

        <MobileSheet
          open={mobileSettingsOpen}
          onOpenChange={setMobileSettingsOpen}
          title="Préférences"
        >
          <div className="space-y-2 px-4 pt-2">
            <div className="grid gap-2 [grid-template-columns:repeat(2,minmax(0,1fr))]">
              {[
                { label: "Tableur", icon: FileSpreadsheet, onClick: () => setSheetTab("all") },
                { label: "Nouvelle liste", icon: Plus, onClick: () => void createList() },
                { label: "Importer", icon: Upload, onClick: () => setImportOpen(true) },
                { label: "Exporter", icon: Download, onClick: () => bulkExport() },
                { label: "Corbeille", icon: Trash2, onClick: () => setTrashOpen(true) },
              ].map(({ label, icon: Icon, onClick }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setMobileSettingsOpen(false);
                    onClick();
                  }}
                  className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-background px-2 py-2 text-[12px] active:bg-surface"
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="px-4 pb-4 pt-6">
            <PeopleSettingsPanel prefs={prefs} onChange={updatePrefs} mobile />
          </div>
        </MobileSheet>

        {!hasItems ? (
          <div className="px-3 pt-4 pb-6">
            <MobileEmptyState
              icon={Users}
              illustration="/images/app/prospects-empty.svg"
              title="Aucun prospect"
              description="Créez un prospect ou importez un fichier CSV depuis Préférences."
              action={{
                label: "Créer un prospect",
                onClick: () => navigate({ to: "/app/people/new" }),
                icon: Plus,
              }}
            />
          </div>
        ) : (
          <>
            <div className="px-3 pt-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSearchQuery(v);
                    setSearchDropdownOpen(v.trim().length > 0);
                  }}
                  onFocus={() => {
                    if (searchQuery.trim().length > 0) setSearchDropdownOpen(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Rechercher un prospect…"
                  className="w-full h-10 rounded-full border border-border bg-background pl-10 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchDropdownOpen(false);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground active:bg-surface"
                    aria-label="Effacer"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>

            {lists && lists.length > 0 && (
              <div className="mt-6 px-3">
                <LeadListTables
                  lists={lists}
                  byId={leadsById}
                  visible={visibleIds}
                  filtered={filtersActive}
                  onOpenSheet={(id) => setSheetTab(id)}
                />
              </div>
            )}

            <CollapsibleSection
              title="Tous les prospects"
              meta={searched.length}
              storageKey="prospects:tous"
              className="mt-6 px-3"
              actions={
                <button
                  type="button"
                  onClick={() => setSheetTab("all")}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-3 text-[13px] font-medium active:bg-surface"
                >
                  <FileSpreadsheet className="size-4" /> Tableur
                </button>
              }
            >
              {prefs.view === "table" ? (
                <MobileNotificationStack
                  leads={searched}
                  selectedIds={selectedIds}
                  onSelectRow={toggleSelectRow}
                  onOpen={(lead) => navigate({ to: "/app/people/$id", params: { id: lead.id } })}
                  bindContext={bindContext}
                  tablesInOwnContainer={prefs.tablesInOwnContainer}
                />
              ) : (
                <CardsView
                  leads={searched}
                  selectedIds={selectedIds}
                  onSelectRow={toggleSelectRow}
                  bindContext={bindContext}
                  onReorder={reorderLeads}
                  cardsPerRow={CARDS_PER_ROW_MOBILE}
                />
              )}
            </CollapsibleSection>
          </>
        )}

        {selectedIds.size > 0 && (
          <>
            <MobileStickyBar
              actions={[
                { label: "Favoris", icon: Bookmark, onClick: () => void bulkSave() },
                {
                  label: "Plus",
                  icon: Send,
                  variant: "secondary",
                  onClick: () => setMobileActions({ ids: Array.from(selectedIds) }),
                },
              ]}
              hint={
                <div className="flex w-full items-center">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-[12px] font-medium text-muted-foreground shadow-[0_2px_0_var(--border)] transition-all active:translate-y-[2px] active:shadow-none"
                  >
                    <X className="size-3.5" />
                    <span className="whitespace-nowrap">Tout désélectionner</span>
                  </button>
                </div>
              }
            />
            <MobileStickyBar.Spacer />
          </>
        )}

        <MobileFilterSheetLocal
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          industry={prefs.industry}
          setIndustry={(v) => updatePrefs({ industry: v })}
          minScore={prefs.minScore}
          setMinScore={(v) => updatePrefs({ minScore: v })}
        />

        {mobileActions && (
          <MobileActionSheet
            open
            onOpenChange={(o) => !o && setMobileActions(null)}
            title={
              mobileActions.ids.length > 1
                ? `${mobileActions.ids.length} prospects`
                : (leads.find((l) => l.id === mobileActions.ids[0])?.name ?? "Actions")
            }
            sections={[
              {
                label: "Actions",
                items: [
                  {
                    label: "Ajouter aux favoris",
                    icon: Bookmark,
                    onSelect: () => {
                      void bulkSave();
                      setMobileActions(null);
                    },
                  },
                  {
                    label: "Exporter en CSV",
                    icon: Download,
                    onSelect: () => {
                      bulkExport(mobileActions.ids);
                      setMobileActions(null);
                    },
                  },
                ],
              },
              {
                // Au doigt, ranger par menu : le glisser-déposer marche mal.
                label: "Déplacer vers",
                items: [
                  ...allPages.map((_, i) => ({
                    label: `Page ${i + 1}`,
                    icon: Layers,
                    onSelect: () => {
                      moveToPage(mobileActions.ids, i);
                      setMobileActions(null);
                    },
                  })),
                  {
                    label: "Nouvelle page",
                    icon: Plus,
                    onSelect: () => {
                      moveToPage(mobileActions.ids, allPages.length);
                      setMobileActions(null);
                    },
                  },
                ],
              },
              {
                label: "Ajouter à une liste",
                items: [
                  ...(lists ?? []).map((l) => ({
                    label: l.name,
                    icon: FileSpreadsheet,
                    onSelect: () => {
                      leadListActions.add(l.id, mobileActions.ids);
                      setMobileActions(null);
                    },
                  })),
                  {
                    label: "Nouvelle liste",
                    icon: Plus,
                    onSelect: () => {
                      const ids = mobileActions.ids;
                      setMobileActions(null);
                      void leadListActions
                        .create(`Liste ${(lists?.length ?? 0) + 1}`)
                        .then((created) => created && leadListActions.add(created.id, ids));
                    },
                  },
                ],
              },
              {
                label: "Changer l'étape",
                items: stages
                  .filter((st) => st !== "Tous")
                  .map((st) => ({
                    label: stageLabels[st] ?? st,
                    icon: CheckSquare,
                    onSelect: () => {
                      void bulkStage(st as NonNullable<Lead["stage"]>, mobileActions.ids);
                      setMobileActions(null);
                    },
                  })),
              },
              {
                label: "Zone de danger",
                items: [
                  {
                    label: "Supprimer",
                    icon: Trash2,
                    destructive: true,
                    onSelect: () => {
                      const ids = mobileActions.ids;
                      setMobileActions(null);
                      window.setTimeout(() => askDelete(ids), 240);
                    },
                  },
                ],
              },
            ]}
          />
        )}

        <MobileConfirmDialog
          open={!!deleteConfirm}
          onOpenChange={(v) => !v && setDeleteConfirm(null)}
          onConfirm={confirmDelete}
          title={`Supprimer ${deleteConfirm?.ids.length ?? 0} prospect${(deleteConfirm?.ids.length ?? 0) > 1 ? "s" : ""} ?`}
          description="Les fiches vont dans la corbeille : vous pourrez les restaurer."
          confirmLabel="Supprimer"
          cancelLabel="Annuler"
          variant="destructive"
        />

        {!prefs.hideKnownPeople && (
          <CollapsibleSection
            title="Suggestion de prospects"
            storageKey="prospects:suggestions"
            className="mt-8 px-3 pb-6"
          >
            <KnownPeopleExplorer preselect={!hasItems} showTitle={false} />
          </CollapsibleSection>
        )}

        {contextMenuNode}
        {searchDropdownNode}
        {dialogs}
      </>
    );
  }

  return (
    <TooltipProvider>
      <ScrollbarStyles />
      <div className="mx-auto w-full max-w-[1400px] space-y-4 md:space-y-6 pb-10">
        <div
          ref={floatingActionsRef}
          className="sticky top-3 z-30 flex justify-end items-center gap-2.5 pointer-events-none -mb-10"
        >
          <div className="pointer-events-auto flex items-center gap-2.5">
            <SettingsMenu prefs={prefs} onChange={updatePrefs} />
            <Link
              to="/app/people/new"
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold bg-primary text-primary-foreground rounded-xl shadow-[0_8px_24px_-8px_color-mix(in_oklab,var(--primary)_35%,transparent)] hover:opacity-90 active:translate-y-[1px] transition-all"
            >
              <Plus className="size-4" strokeWidth={2.2} /> Ajouter
            </Link>
          </div>
        </div>

        <PageHeader
          eyebrow="Prospects"
          title="Vos prospects."
          description={
            hasItems
              ? `${searched.length} sur ${leads.length} · ${savedCount} sauvegardés`
              : "0 prospect · 0 sauvegardés"
          }
          actions={
            <>
              <div className="inline-flex items-center rounded-md border border-border p-0.5 bg-surface/40">
                <button
                  onClick={() => void doUndo()}
                  disabled={undoStack.length === 0}
                  title="Annuler"
                  className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <Undo2 className="size-3.5" />
                </button>
                <button
                  onClick={() => void doRedo()}
                  disabled={redoStack.length === 0}
                  title="Rétablir"
                  className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <Redo2 className="size-3.5" />
                </button>
              </div>
              {hasItems && (
                <Link
                  to="/app/people/signals"
                  className="inline-flex items-center gap-1 px-2 md:px-3 py-1 text-[11px] md:text-xs border border-border rounded-md hover:bg-surface transition-colors"
                >
                  <BellRing className="size-3 md:size-3.5" /> Pourquoi maintenant
                </Link>
              )}
              <button
                onClick={() => void createList()}
                className="inline-flex items-center gap-1 px-2 md:px-3 py-1 text-[11px] md:text-xs border border-border rounded-md hover:bg-surface transition-colors"
              >
                <Plus className="size-3 md:size-3.5" /> Nouvelle liste
              </button>
              <button
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1 px-2 md:px-3 py-1 text-[11px] md:text-xs border border-border rounded-md hover:bg-surface transition-colors"
              >
                <Upload className="size-3 md:size-3.5" /> Importer
              </button>
              {hasItems && (
                <button
                  onClick={() => bulkExport()}
                  className="inline-flex items-center gap-1 px-2 md:px-3 py-1 text-[11px] md:text-xs border border-border rounded-md hover:bg-surface transition-colors"
                >
                  <Download className="size-3 md:size-3.5" /> Exporter
                </button>
              )}
              <button
                onClick={() => setTrashOpen(true)}
                title="Corbeille"
                aria-label="Corbeille"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] md:text-xs border border-border rounded-md hover:bg-surface transition-colors"
              >
                <Trash2 className="size-3 md:size-3.5" />
              </button>
            </>
          }
        />

        {!hasItems ? (
          <EmptyState
            icon={Users}
            illustration="/images/app/prospects-empty.svg"
            title="Aucun prospect"
            description="Créez un prospect ou importez un fichier CSV."
            actionLabel="Créer un prospect"
            onAction={() => navigate({ to: "/app/people/new" })}
          />
        ) : (
          <>
            <section className="section-atelier p-3 md:p-4 space-y-3">
              <FilterGrid>
                <FilterDropdown
                  label="Industrie"
                  icon={Building2}
                  value={prefs.industry}
                  onChange={(v) => updatePrefs({ industry: v })}
                  options={industries.map((i) => ({ value: i, label: i }))}
                  allLabel="Toutes les industries"
                />
                <FilterDropdown
                  label="Étape"
                  icon={CheckSquare}
                  value={prefs.stage}
                  onChange={(v) => updatePrefs({ stage: v })}
                  options={stages.map((s) => ({
                    value: s,
                    label: s === "Tous" ? "Tous" : (stageLabels[s] ?? s),
                  }))}
                  allLabel="Toutes les étapes"
                  width={220}
                />

                <div className="flex items-center justify-between gap-1.5 text-xs md:text-sm h-10 px-3 border border-border rounded-lg bg-background">
                  <span className="text-muted-foreground inline-flex items-center gap-1">
                    Score
                    <span aria-label="au moins">≥</span>
                  </span>
                  <ScoreStepper
                    value={String(prefs.minScore)}
                    onChange={(v) => updatePrefs({ minScore: Number(v) || 0 })}
                    size="sm"
                    className="w-auto shrink-0"
                  />
                </div>

                {followUpToggle}

                <PageSizeSelect
                  value={prefs.pageSize}
                  onChange={(n) => {
                    updatePrefs({ pageSize: n });
                    // Pages rangées à la main : les refaire à la nouvelle taille.
                    if (customPages) {
                      commitPages([{ name: "", leadIds: leads.map((l) => l.id) }]);
                      toast.success(`Pages refaites : ${n} prospects par page`);
                    }
                  }}
                />
              </FilterGrid>

              <div className="relative w-full">
                <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSearchQuery(v);
                    setSearchDropdownOpen(v.trim().length > 0);
                  }}
                  onFocus={() => {
                    if (searchQuery.trim().length > 0) setSearchDropdownOpen(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Rechercher un prospect par nom, entreprise, email…"
                  className="w-full h-12 pl-12 pr-12 rounded-xl border border-border bg-background text-sm md:text-base focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40 shadow-[0_2px_0_var(--border)] focus:shadow-none focus:translate-y-[2px] transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setSearchDropdownOpen(false);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground hover:bg-surface hover:text-foreground transition-colors"
                    aria-label="Effacer la recherche"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </section>

            {lists && lists.length > 0 && (
              <LeadListTables
                lists={lists}
                byId={leadsById}
                visible={visibleIds}
                filtered={filtersActive}
                onOpenSheet={(id) => setSheetTab(id)}
              />
            )}

            <CollapsibleSection
              title="Tous les prospects"
              meta={searched.length}
              storageKey="prospects:tous"
              actions={
                <button
                  type="button"
                  onClick={() => setSheetTab("all")}
                  className="inline-flex h-8 items-center gap-2 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                >
                  <FileSpreadsheet className="size-4" /> Tableur
                </button>
              }
            >
              {prefs.view === "table" && (
                <div className="flex gap-2">
                  <PageRail
                    count={tablePages.length}
                    current={shownPage}
                    onSelect={setTablePage}
                    className="sticky top-20 self-start"
                  />
                  <div
                    ref={tableDockRef}
                    className="relative z-40 flex min-h-0 min-w-0 flex-1 flex-col"
                    style={{ maxHeight: tableDockMaxHeight, overflowAnchor: "none" }}
                  >
                    <AutoScrollOnDrag className="force-visible-scrollbar relative bg-background section-atelier p-0 shadow-sm rounded-2xl border border-border overflow-hidden flex min-h-0 flex-col">
                      <DataTable
                        data={searched}
                        columns={columns}
                        keyExtractor={(row: any) => row.id}
                        onRowClick={() => {}}
                        onRowContextMenu={(e: React.MouseEvent, id: string) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const multi = selectedIds.has(id) && selectedIds.size > 1;
                          if (!multi) setSelectedIds(new Set([id]));
                          ctx.open(e.clientX, e.clientY, { id, multi });
                        }}
                        reorderable
                        onReorder={reorderLeads}
                        selectedIds={selectedIds}
                        onSelectRow={toggleSelectRow}
                        onSelectRange={(updates) => {
                          setSelectedIds((previous) => {
                            const next = new Set(previous);
                            updates.forEach(({ id, selected }) => {
                              if (selected) next.add(id);
                              else next.delete(id);
                            });
                            return next;
                          });
                        }}
                        onRangeAction={(action, id, active) => {
                          if (action === "saved") updateLead(id, { saved: active });
                        }}
                        emptyMessage="Aucun prospect ne correspond à ces filtres."
                        stickyHeader={true}
                        compact={prefs.density === "compact"}
                        comfortable={prefs.density === "comfortable"}
                        pageSize={pageSizeShown}
                        pages={tablePages}
                        page={shownPage}
                        onPageChange={setTablePage}
                        showPagination={true}
                        forceVisibleScrollbar
                        disableHorizontalScroll={false}
                        extraHeader={
                          <Popover open={columnsMenuOpen} onOpenChange={setColumnsMenuOpen}>
                            <PopoverTrigger asChild>
                              <button className="grid size-6 place-items-center rounded hover:bg-surface text-muted-foreground border border-dashed border-border">
                                <Plus className="size-3.5" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-56 p-2">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 px-1">
                                Colonnes
                              </p>
                              <div className="space-y-1">
                                {[
                                  { key: "showPoste", label: "Poste" },
                                  { key: "showLangue", label: "Langue" },
                                  { key: "showPays", label: "Pays" },
                                  { key: "showSite", label: "Site Web" },
                                  { key: "showCompanySize", label: "Taille entreprise" },
                                  { key: "showIndustry", label: "Secteur" },
                                  { key: "showTrader", label: "Trader" },
                                ].map((col) => (
                                  <label
                                    key={col.key}
                                    className="flex items-center gap-2 px-1 py-1.5 hover:bg-surface rounded cursor-pointer text-xs"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={(prefs as any)[col.key]}
                                      onChange={(e) =>
                                        updatePrefs({ [col.key]: e.target.checked } as any)
                                      }
                                      className="rounded border-border text-primary focus:ring-primary"
                                    />
                                    {col.label}
                                  </label>
                                ))}
                              </div>
                            </PopoverContent>
                          </Popover>
                        }
                      />
                    </AutoScrollOnDrag>
                  </div>
                </div>
              )}

              {prefs.view === "cards" && (
                <CardsView
                  leads={searched}
                  selectedIds={selectedIds}
                  onSelectRow={toggleSelectRow}
                  bindContext={bindContext}
                  onReorder={reorderLeads}
                  cardsPerRow={CARDS_PER_ROW}
                />
              )}
            </CollapsibleSection>
          </>
        )}

        {!prefs.hideKnownPeople && (
          <CollapsibleSection title="Suggestion de prospects" storageKey="prospects:suggestions">
            <KnownPeopleExplorer preselect={!hasItems} showTitle={false} />
          </CollapsibleSection>
        )}
      </div>

      {selectedIds.size > 0 && (
        <div className="sticky bottom-4 z-50 h-0 w-full pointer-events-none">
          <div className="absolute inset-x-0 bottom-0 flex justify-center">
            <div className="pointer-events-auto flex w-max max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-2 rounded-2xl border border-border bg-background/95 px-3 py-2 shadow-[0_12px_40px_-12px_color-mix(in_oklab,var(--foreground)_35%,transparent)] backdrop-blur animate-in slide-in-from-bottom-4 fade-in">
              <span className="shrink-0 whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {selectedIds.size} sélectionné{selectedIds.size > 1 ? "s" : ""}
              </span>
              <span className="w-px h-5 bg-border shrink-0" />
              <DropdownMenu>
                <DropdownMenuTrigger className="shrink-0 inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-[12px] text-foreground hover:bg-surface transition-colors">
                  Étape… <ChevronDown className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="top" className="min-w-[10rem]">
                  {stages
                    .filter((st) => st !== "Tous")
                    .map((st) => (
                      <DropdownMenuItem
                        key={st}
                        className="text-[13px]"
                        onSelect={() => void bulkStage(st as NonNullable<Lead["stage"]>)}
                      >
                        {stageLabels[st] ?? st}
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <button
                onClick={() => void bulkSave()}
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] text-foreground hover:bg-surface transition-colors"
              >
                <Bookmark className="size-3.5" /> Sauvegarder
              </button>
              <button
                onClick={() => setSequenceIds(Array.from(selectedIds))}
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] text-foreground hover:bg-surface transition-colors"
              >
                <Send className="size-3.5" /> Séquence
              </button>
              <button
                onClick={() => bulkExport()}
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] text-foreground hover:bg-surface transition-colors"
              >
                <Download className="size-3.5" /> Exporter
              </button>
              <span className="w-px h-5 bg-border shrink-0" />
              <button
                onClick={() => askDelete(Array.from(selectedIds))}
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] text-destructive hover:bg-destructive/10 transition-colors"
              >
                <Trash2 className="size-3.5" /> Supprimer
              </button>
              <span className="w-px h-5 bg-border shrink-0" />
              <button
                onClick={() => setSelectedIds(new Set())}
                className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-surface hover:text-foreground transition-colors"
                title="Tout désélectionner"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {contextMenuNode}
      {searchDropdownNode}

      <ConfirmDialog
        open={!!deleteConfirm}
        onOpenChange={(v) => !v && setDeleteConfirm(null)}
        onConfirm={confirmDelete}
        title={`Supprimer ${deleteConfirm?.ids.length ?? 0} prospect${(deleteConfirm?.ids.length ?? 0) > 1 ? "s" : ""} ?`}
        description="Les fiches vont dans la corbeille : vous pourrez les restaurer (Ctrl+Z ou bouton Corbeille)."
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        variant="destructive"
      />
      {dialogs}
    </TooltipProvider>
  );
}
