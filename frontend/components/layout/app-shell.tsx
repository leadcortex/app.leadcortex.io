// frontend/components/layout/app-shell.tsx

import { Link, useRouterState } from "@tanstack/react-router";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
  type DependencyList,
} from "react";
import {
  LayoutDashboard,
  LayoutGrid,
  MapFold,
  Users,
  Building2,
  Layers,
  Send,
  Mail,
  MessageSquare,
  Briefcase,
  Workflow,
  BarChart3,
  Eye,
  FileInput,
  GraduationCap,
  Settings,
  AgentIA,
} from "@/components/icons";
import { useAppStore } from "@/lib/state/store";
import { useIsMobile, useHydrated } from "@/hooks/use-mobile";
import { useKeyboardViewportVars } from "@/hooks/use-virtual-keyboard";
import { useSidebarSide, useMobileNavSide } from "@/lib/core/layout-prefs";
import { HeaderSearch, type SearchPage } from "@/components/layout/header-search";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { AssistantSidebar } from "@/components/ai-assistant/assistant-sidebar";
import { AssistantDockButton } from "@/components/ai-assistant/assistant-dock-button";
import { NavTour } from "@/components/layout/nav-tour";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { SuggestionCortex } from "@/components/suggestion/suggestion-cortex";
import { AppTabs, TabProvider } from "@/components/layout/app-tabs";
import { NotificationCenter } from "@/components/layout/notification-center";
import { MobileTopBar } from "@/components/mobile/mobile-top-bar";
import {
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  SettingsProvider,
  useSettings,
} from "@/components/settings/settings-context";
import { SettingsModal } from "@/components/settings/settings-modal";
import { cn } from "@/lib/core/utils";
import { FEATURES, isPausedRoute } from "@/lib/core/feature-flags";

type NavItem = { to: string; label: string; icon: typeof Users; exact?: boolean; badge?: string };
type NavGroup = { label: string; items: NavItem[] };

const ALL_GROUPS: NavGroup[] = [
  {
    label: "Accueil",
    items: [
      { to: "/app", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { to: "/app/hub", label: "Hub", icon: LayoutGrid },
    ],
  },
  {
    label: "Academy",
    items: [{ to: "/app/academy", label: "Parcours", icon: GraduationCap }],
  },
  {
    label: "Prospecter & enrichir",
    items: [
      { to: "/app/people", label: "Prospects", icon: Users },
      { to: "/app/companies", label: "Entreprises", icon: Building2 },
      { to: "/app/carte", label: "Carte Lead", icon: MapFold },
      { to: "/app/agent", label: "Agent IA", icon: AgentIA },
      { to: "/app/enrichment", label: "Enrichissement", icon: Layers },
    ],
  },
  {
    label: "Engager",
    items: [
      { to: "/app/sequences", label: "Séquences", icon: Send },
      { to: "/app/emails", label: "Emails", icon: Mail },
    ],
  },
  {
    label: "Gagner",
    items: [
      { to: "/app/conversations", label: "Conversations", icon: MessageSquare },
      { to: "/app/deals", label: "Opportunités", icon: Briefcase },
    ],
  },
  {
    label: "Outils",
    items: [
      { to: "/app/workflows", label: "Workflows", icon: Workflow },
      { to: "/app/analytics", label: "Analyses", icon: BarChart3 },
    ],
  },
  {
    label: "Inbound",
    items: [
      { to: "/app/visitors", label: "Visiteurs", icon: Eye },
      { to: "/app/forms", label: "Formulaires", icon: FileInput },
    ],
  },
];

// Les modules en pause (voir mis-de-cote/README.md) n'apparaissent nulle part.
const staticGroups: NavGroup[] = ALL_GROUPS.map((group) => ({
  ...group,
  items: group.items.filter((item) => !isPausedRoute(item.to)),
})).filter((group) => group.items.length > 0);

const RightPanelContext = createContext<(node: ReactNode) => void>(() => {});

export function useRightPanel(_node: ReactNode, _deps: DependencyList) {
  useContext(RightPanelContext);
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <TabProvider>
      <SettingsProvider>
        <AppShellBody>{children}</AppShellBody>
      </SettingsProvider>
    </TabProvider>
  );
}

function AppShellBody({ children }: { children: ReactNode }) {
  // Mise en page d'après la page réellement affichée (resolvedLocation), pas celle visée :
  // sinon l'ancienne page se retrouve dans la mise en page de la nouvelle pendant le chargement.
  const pathname = useRouterState({
    select: (r) => (r.resolvedLocation ?? r.location).pathname,
  });
  const isMobile = useIsMobile();
  useKeyboardViewportVars();
  // « Style Render » : angles quasi droits sur les éléments de l'application
  // (les conteneurs gardent leurs arrondis). Voir data-ui-shape dans styles.css.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.uiShape = "droit";
    return () => {
      delete root.dataset.uiShape;
    };
  }, []);
  const hydrated = useHydrated();
  const embed = useRouterState({ select: (r) => /[?&]embed=1(?:&|$)/.test(r.location.searchStr) });
  const sidebarSide = useSidebarSide();
  const mobileNavSide = useMobileNavSide();
  const { emails, tasks } = useAppStore();

  const isReversed = sidebarSide === "right";
  const mobileNavIsTop = mobileNavSide === "top";

  const isWorkflowBuilder =
    FEATURES.workflows &&
    /^\/app\/workflows\/(?!$)/.test(pathname) &&
    pathname !== "/app/workflows" &&
    pathname !== "/app/workflows/";

  const isFullBleed = /^\/app\/(conversations|emails|academy|carte)/.test(pathname);

  const groups = useMemo(() => {
    const pendingTasks = tasks.filter((t) => !t.done).length;
    return staticGroups.map((g) => ({
      ...g,
      items: g.items.map((it) => {
        if (it.to === "/app/hub" && pendingTasks > 0) return { ...it, badge: String(pendingTasks) };
        return it;
      }),
    }));
  }, [tasks]);

  const badges = useMemo(() => {
    const map: Record<string, string> = {};
    for (const g of groups) for (const it of g.items) if (it.badge) map[it.to] = it.badge;
    return map;
  }, [groups]);

  // Mode intégré (?embed=1) : la page de l'agent dans un cadre, sans barre latérale ni en-tête.
  // Mêmes routes et même authentification, seul l'habillage est masqué.
  if (embed && pathname.startsWith("/app/") && !pathname.startsWith("/app/agent")) {
    return (
      <div className="app-decor h-dvh overflow-y-auto bg-background text-sm text-foreground">
        <div className={cn(!isFullBleed && "p-4")}>{children}</div>
      </div>
    );
  }

  // L'agent prend tout l'écran : ni barre latérale ni barre du bas, seulement son retour.
  if (pathname.startsWith("/app/agent")) {
    return (
      <>
        <div
          data-tab-capture
          className="app-decor h-dvh overflow-hidden bg-background text-sm text-foreground"
        >
          {children}
        </div>
        <SettingsModal />
      </>
    );
  }

  if (isWorkflowBuilder) {
    if (isMobile) {
      return (
        <>
          <div
            data-tab-capture
            className="h-dvh w-screen overflow-hidden bg-background text-foreground text-sm"
          >
            {children}
          </div>
          <SettingsModal />
        </>
      );
    }
    return (
      <>
        <div className="flex h-dvh flex-col overflow-hidden bg-muted/40 text-foreground text-sm p-2 gap-2">
          <TopBar />
          <div
            data-tab-capture
            className="flex-1 min-h-0 overflow-hidden rounded-2xl border border-border/70 bg-background shadow-sm"
          >
            {children}
          </div>
        </div>
        <SettingsModal />
      </>
    );
  }

  return (
    <>
      <div
        className={cn(
          "flex h-dvh overflow-hidden bg-muted/40 text-foreground text-sm p-2 gap-2 pb-[var(--pen-nav-h,68px)] md:pb-2",
          isReversed && "flex-row-reverse",
        )}
      >
        <AppSidebar badges={badges} />

        <div className="flex-1 min-w-0 flex flex-col min-h-0 gap-2">
          {!hydrated ? <TopBarPlaceholder /> : isMobile ? <MobileTopBar /> : <TopBar />}

          <div className={cn("flex-1 flex min-h-0 gap-2", isReversed && "flex-row-reverse")}>
            <main
              data-tab-capture
              className="app-decor flex-1 min-w-0 min-h-0 overflow-hidden rounded-2xl border border-border/70 bg-background shadow-sm"
            >
              {isFullBleed ? (
                <div className="h-full min-h-0 max-w-full">{children}</div>
              ) : (
                <div
                  data-tab-scroll
                  className="h-full min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
                >
                  <div className="p-4 md:p-8">{children}</div>
                </div>
              )}
            </main>

            <SuggestionCortex />
            {FEATURES.assistant && <AssistantSidebar />}
          </div>
        </div>

        <MobileBottomNav />
      </div>
      <SettingsModal />
    </>
  );
}

function TopBarPlaceholder() {
  return (
    <header className="relative z-[45] flex shrink-0 items-center gap-2 rounded-2xl border border-border/70 bg-background p-1 shadow-sm md:h-14 md:px-3 md:py-0">
      <div className="hidden w-full items-center justify-between gap-4 md:flex">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
          <div className="h-8 w-32 shrink-0 animate-pulse rounded-lg bg-surface/60" />
          <div className="h-8 w-32 shrink-0 animate-pulse rounded-lg bg-surface/60" />
          <div className="h-8 w-32 shrink-0 animate-pulse rounded-lg bg-surface/60" />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="size-9 animate-pulse rounded-lg bg-surface/60" />
          <div className="size-9 animate-pulse rounded-lg bg-surface/60" />
          <div className="size-9 animate-pulse rounded-lg bg-surface/60" />
        </div>
      </div>

      <div className="flex w-full items-center gap-1 md:hidden">
        <div className="size-11 shrink-0 animate-pulse rounded-full bg-surface/60" />
        <div className="h-11 flex-1 animate-pulse rounded-full bg-surface/60" />
        <div className="size-11 shrink-0 animate-pulse rounded-full bg-surface/60" />
      </div>
    </header>
  );
}

function TopBar() {
  const { openSettings } = useSettings();

  const pages: SearchPage[] = useMemo(() => {
    const settingsGroups = new Map(SETTINGS_GROUPS.map((group) => [group.key, group.label]));
    return [
      ...staticGroups.flatMap((group) =>
        group.items.map((item) => ({
          label: item.label,
          to: item.to,
          group: group.label,
          icon: item.icon,
        })),
      ),
      ...SETTINGS_SECTIONS.map((section) => ({
        id: `settings-${section.key}`,
        label: section.label,
        to: "/app/settings",
        group: `Paramètres · ${settingsGroups.get(section.group) ?? "Paramètres"}`,
        icon: Settings,
        description: section.description,
        keywords: `${section.key} ${section.keywords ?? ""}`,
        onSelect: () => openSettings(section.key),
      })),
    ];
  }, [openSettings]);

  return (
    <header className="relative z-[45] flex h-14 shrink-0 items-center justify-between gap-4 rounded-2xl border border-border/70 bg-background px-3 shadow-sm">
      <div className="flex min-w-0 flex-1 items-center">
        <AppTabs />
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <HeaderSearch pages={pages} />

        <NotificationCenter />

        {FEATURES.assistant && <AssistantDockButton />}
      </div>
    </header>
  );
}
