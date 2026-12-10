// frontend/components/layout/app-sidebar.tsx

import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getBeta } from "@server/billing/beta.functions";
import {
  LayoutDashboard,
  Users,
  Building2,
  MapFold,
  Send,
  Mail,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Crown,
  Info,
  HelpCircle,
  Sun,
  Moon,
  Monitor,
  LogOut,
  ChevronRight,
  ChevronsUpDown,
  AgentIA,
  Layers,
} from "@/components/icons";
import { toast } from "sonner";
import { cn } from "@/lib/core/utils";
import { BrandLogo } from "@/components/brand/brand-logo";
import { BrandLogoMark } from "@/components/brand/brand-logo-mark";
import { LetterAvatar } from "@/components/ui/letter-avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { startNavTour } from "@/components/layout/nav-tour";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { useSettings } from "@/components/settings/settings-context";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useAppStore } from "@/lib/state/store";
import { betterAuthClient } from "@/lib/auth/better-auth-client";
import { useTheme } from "@/lib/core/theme";
import { isPausedRoute } from "@/lib/core/feature-flags";

const COLLAPSE_STORAGE_KEY = "leadcortex:app-sidebar-collapsed";

type Item = { to: string; label: string; icon: typeof Users; exact?: boolean; badge?: string };
type Group = { label: string; items: Item[] };

// Sections du MVP uniquement. Les autres sont rangées dans mis-de-cote/
// (voir mis-de-cote/README.md pour les remettre).
const ALL_GROUPS: Group[] = [
  {
    label: "Accueil",
    items: [{ to: "/app", label: "Dashboard", icon: LayoutDashboard, exact: true }],
  },
  {
    label: "Prospecter",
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
];

// Même filtre que app-shell : une page en pause (feature-flags) n'apparaît pas.
const GROUPS: Group[] = ALL_GROUPS.map((group) => ({
  ...group,
  items: group.items.filter((item) => !isPausedRoute(item.to)),
})).filter((group) => group.items.length > 0);

export function AppSidebar({ badges = {} }: { badges?: Record<string, string> }) {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const [saved, setSaved] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [openedWhileNarrow, setOpenedWhileNarrow] = useState(false);
  const collapsed = narrow ? !openedWhileNarrow : saved;
  const { openSettings } = useSettings();
  const beta = useQuery({ queryKey: ["beta"], queryFn: () => getBeta(), staleTime: Infinity });

  useEffect(() => {
    try {
      setSaved(window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1");
    } catch {}
    // En pixels CSS : une fenêtre réduite comme un zoom fort passent sous le seuil.
    const query = window.matchMedia("(max-width: 1199px)");
    const sync = () => {
      setNarrow(query.matches);
      setOpenedWhileNarrow(false);
    };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const toggle = () => {
    // Rouvrir sur écran étroit reste temporaire : la préférence grand écran n'est pas touchée.
    if (narrow) return setOpenedWhileNarrow((v) => !v);
    setSaved(!saved);
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, saved ? "0" : "1");
    } catch {}
  };

  const isActive = (item: Item) =>
    item.exact ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`);

  const renderItem = (item: Item) => {
    const Icon = item.icon;
    const active = isActive(item);
    const badge = badges[item.to];

    const link = (
      <Link
        to={item.to}
        className={cn(
          "relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 ease-out",
          collapsed && "justify-center px-0",
          active
            ? "bg-primary/[0.08] text-primary font-medium"
            : "text-muted-foreground hover:text-foreground hover:bg-surface/80",
        )}
      >
        <Icon
          className="size-5 shrink-0"
          tone={active ? "strong" : "soft"}
          accent={active ? "primary" : undefined}
        />
        {!collapsed && <span className="truncate">{item.label}</span>}
        {!collapsed && badge && (
          <span className="counter-pill counter-pill--sm ml-auto">{badge}</span>
        )}
        {collapsed && badge && (
          <span className="absolute right-3 top-2 size-1.5 rounded-full bg-primary" aria-hidden />
        )}
      </Link>
    );
    if (!collapsed) return <li key={item.to}>{link}</li>;

    return (
      <li key={item.to} className="relative">
        <Tooltip>
          <TooltipTrigger asChild>{link}</TooltipTrigger>
          <TooltipContent side="right">
            {item.label}
            {badge ? ` · ${badge}` : ""}
          </TooltipContent>
        </Tooltip>
      </li>
    );
  };

  const collapseButton = (
    <button
      type="button"
      onClick={toggle}
      aria-label={collapsed ? "Déplier la barre latérale" : "Replier la barre latérale"}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-lg",
        "text-muted-foreground hover:text-foreground hover:bg-surface/80 transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {collapsed ? (
        <PanelLeftOpen className="size-4" strokeWidth={1.75} />
      ) : (
        <PanelLeftClose className="size-4" strokeWidth={1.75} />
      )}
    </button>
  );

  return (
    <TooltipProvider delayDuration={200}>
      <aside
        data-sidebar="app"
        className={cn(
          "hidden md:flex h-full shrink-0 flex-col overflow-hidden",
          "rounded-2xl border border-border/70 bg-background shadow-sm",
          "p-3 gap-3",
          "transition-[width] duration-200 ease-out",
          collapsed ? "w-[76px]" : "w-64",
        )}
      >
        <div
          className={cn(
            "flex shrink-0",
            collapsed
              ? "flex-col items-center gap-2 py-1"
              : "h-10 items-center justify-between pl-3",
          )}
        >
          {collapsed ? (
            <Link to="/app" aria-label="Sonavit">
              <BrandLogoMark size={28} />
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              <BrandLogo size={28} to="/app" />
              {beta.data && <span className="counter-pill counter-pill--sm">Bêta</span>}
            </div>
          )}
          {collapseButton}
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto scrollbar-hide">
          {GROUPS.map((group, index) => (
            <div key={group.label} className={cn(index > 0 && (collapsed ? "mt-2" : "mt-4"))}>
              {!collapsed && index > 0 && (
                <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
              )}
              {collapsed && index > 0 && (
                <div aria-hidden className="mx-3 mb-2 h-px bg-border/60" />
              )}
              <ul className="space-y-0.5">{group.items.map(renderItem)}</ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-border/60 pt-3">
          <UserMenu collapsed={collapsed} onOpenSettings={openSettings} />
        </div>
      </aside>
    </TooltipProvider>
  );
}

function UserMenu({
  collapsed,
  onOpenSettings,
}: {
  collapsed: boolean;
  onOpenSettings: (
    section?: import("@/components/settings/settings-context").SettingsSection,
  ) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { clearUser } = useAppStore();
  const [open, setOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const user = useCurrentUser();

  const close = () => setOpen(false);

  const handleSettings = () => {
    close();
    onOpenSettings("general");
  };

  const handleUpgrade = () => {
    close();
    onOpenSettings("billing");
    toast.success("Direction la facturation…");
  };

  const handleLearnMore = () => {
    close();
    toast.info("Page « En savoir plus » bientôt disponible.");
  };

  const handleLogout = () => {
    close();
    setLogoutOpen(true);
  };

  const confirmLogout = async () => {
    try {
      const { error } = await betterAuthClient.signOut();
      if (error) throw new Error(`Logout failed (${error.status}).`);
      clearUser();
      queryClient.setQueryData(["current-user"], null);
      setLogoutOpen(false);
      toast.success("Vous avez été déconnecté");
      window.location.assign("/login");
    } catch {
      toast.error("La déconnexion a échoué. Veuillez réessayer.");
    }
  };

  const chipInner = collapsed ? (
    <UserMenuAvatar name={user.fullName} src={user.avatarUrl} size={32} />
  ) : (
    <>
      <UserMenuAvatar name={user.fullName} src={user.avatarUrl} size={32} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[13px] font-medium text-foreground">
          {user.fullName}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{user.plan}</span>
      </span>
      <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
    </>
  );

  const chipClass = cn(
    "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors",
    "hover:bg-surface/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    "data-[state=open]:bg-surface/80",
    collapsed && "justify-center px-0",
  );

  const trigger = (
    <PopoverTrigger asChild>
      <button type="button" className={chipClass} aria-label="Menu du compte">
        {chipInner}
      </button>
    </PopoverTrigger>
  );

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>{trigger}</TooltipTrigger>
            <TooltipContent side="right">{user.fullName}</TooltipContent>
          </Tooltip>
        ) : (
          trigger
        )}

        <PopoverContent
          side="top"
          align={collapsed ? "start" : "end"}
          sideOffset={8}
          alignOffset={collapsed ? 6 : -6}
          collisionPadding={{ top: 8, right: 12, bottom: 12, left: 12 }}
          className="w-[280px] overflow-hidden rounded-xl border border-border bg-popover p-0 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.35)]"
        >
          {user.email && (
            <div className="border-b border-border/70 px-3 py-3">
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </div>
          )}

          <div className="p-1">
            <MenuButton icon={Settings} label="Paramètres" onClick={handleSettings} />
            <MenuButton
              icon={HelpCircle}
              label="Visite guidée"
              onClick={() => {
                close();
                startNavTour();
              }}
            />
            <ThemeQuickSwitch />
          </div>

          <div className="mx-1 h-px bg-border/70" />

          <div className="p-1">
            <MenuButton icon={Crown} label="Mettre le forfait à niveau" onClick={handleUpgrade} />
            {/* « Obtenir de l'aide » est regroupé ici (même contenu). */}
            <MenuButton
              icon={Info}
              label="En savoir plus"
              onClick={handleLearnMore}
              trailing="chevron"
            />
          </div>

          <div className="mx-1 h-px bg-border/70" />

          <div className="p-1">
            <MenuButton
              icon={LogOut}
              label="Se déconnecter"
              onClick={handleLogout}
              variant="destructive"
            />
          </div>
        </PopoverContent>
      </Popover>

      <ConfirmDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        onConfirm={confirmLogout}
        title="Se déconnecter ?"
        description="Votre travail enregistré restera disponible à votre prochaine connexion."
        confirmLabel="Se déconnecter"
        cancelLabel="Rester connecté"
        variant="destructive"
      />
    </>
  );
}

function UserMenuAvatar({ name, src, size }: { name: string; src: string | null; size: number }) {
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      <LetterAvatar name={name} size={size} shape="rounded" />
      {src && (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          className="absolute inset-0 size-full rounded-[22%] object-cover"
        />
      )}
    </span>
  );
}

function MenuButton({
  icon: Icon,
  label,
  onClick,
  trailing,
  variant = "default",
  truncate = false,
}: {
  icon: typeof Settings;
  label: string;
  onClick: () => void;
  trailing?: "chevron";
  variant?: "default" | "destructive";
  truncate?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-9 w-full items-center gap-3 rounded-lg px-2 text-left text-sm transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        variant === "destructive"
          ? "text-foreground hover:bg-destructive/10 hover:text-destructive"
          : "text-foreground hover:bg-surface",
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
      <span className={cn("min-w-0 flex-1", truncate ? "truncate" : "")}>{label}</span>
      {trailing === "chevron" && (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
      )}
    </button>
  );
}

const THEME_OPTIONS = [
  { value: "light", label: "Clair", icon: Sun },
  { value: "dark", label: "Sombre", icon: Moon },
  { value: "system", label: "Système", icon: Monitor },
] as const;

/** Changement de thème rapide depuis le menu du compte. */
function ThemeQuickSwitch() {
  const { mode, setMode } = useTheme();
  return (
    <div className="flex h-9 items-center gap-3 px-2 text-sm">
      {mode === "dark" ? (
        <Moon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
      ) : (
        <Sun className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
      )}
      <span className="flex-1 text-foreground">Thème</span>
      <div
        role="radiogroup"
        aria-label="Thème"
        className="flex items-center gap-0.5 rounded-lg bg-secondary/60 p-0.5"
      >
        {THEME_OPTIONS.map((opt) => {
          const active = mode === opt.value;
          const Icon = opt.icon;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={opt.label}
              title={opt.label}
              onClick={() => setMode(opt.value)}
              className={cn(
                "grid size-7 place-items-center rounded-md transition-colors",
                active
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" strokeWidth={1.75} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
