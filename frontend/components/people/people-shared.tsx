// frontend/components/people/people-shared.tsx

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  LayoutGrid,
  List as ListIcon,
  Mail,
  Maximize2,
  Minus,
  Phone,
  Plus,
  Radio,
  Send,
  Settings,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  type LucideIcon,
} from "@/components/icons";
import { LetterAvatar } from "@/components/ui/letter-avatar";
import { CompanyLogo } from "@/components/company-logo";
import type { ContextMenuSection } from "@/components/common/context-menu";
import { cn } from "@/lib/core/utils";
import {
  PAGE_SIZE_OPTIONS,
  type PeopleDensity,
  type PeoplePreferences,
  type PeopleView,
} from "@/lib/people/preferences";

export function ProspectAvatarBadge({
  name,
  avatarUrl,
  company,
  companyLogoUrl,
  size = 36,
}: {
  name: string;
  avatarUrl?: string;
  company: string;
  companyLogoUrl?: string;
  size?: number;
}) {
  const logoSize = Math.max(14, Math.round(size * 0.5));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          draggable={false}
          className="size-full rounded-full object-cover ring-1 ring-border/50"
        />
      ) : (
        <LetterAvatar name={name} size={size} shape="circle" />
      )}
      <span
        aria-hidden
        className="absolute -bottom-0.5 -right-0.5 grid place-items-center overflow-hidden rounded-full border-2 border-background bg-background shadow-[0_1px_2px_color-mix(in_oklab,var(--foreground)_20%,transparent)]"
        style={{ width: logoSize, height: logoSize }}
      >
        {companyLogoUrl ? (
          <img
            src={companyLogoUrl}
            alt={company}
            draggable={false}
            className="block size-full object-cover"
          />
        ) : (
          <CompanyLogo name={company} size={logoSize - 4} className="rounded-full" />
        )}
      </span>
    </div>
  );
}

export type LeadContextActions = {
  onOpen: () => void;
  onEmail: () => void;
  onCall: () => void;
  onSave: () => void;
  onCopyEmail: () => void;
  onExport: () => void;
  /** Hors MVP (enrichissement, séquences) : l'entrée n'apparaît que si l'action existe. */
  onEnrich?: () => void;
  onDelete: () => void;
  onSequence?: () => void;
  /** Listes où ranger la sélection (une entrée par liste). */
  lists?: { id: string; name: string }[];
  onAddToList?: (listId: string) => void;
  isSaved: boolean;
  hasEmail: boolean;
  hasPhone: boolean;
  selectionCount: number;
};

export function buildLeadContextMenu(actions: LeadContextActions): ContextMenuSection[] {
  const multi = actions.selectionCount > 1;
  return [
    {
      id: "quick",
      label: multi ? `${actions.selectionCount} éléments` : undefined,
      items: [
        {
          id: "open",
          label: "Ouvrir la fiche",
          icon: UserRound,
          onSelect: actions.onOpen,
          disabled: multi,
        },
        {
          id: "email",
          label: "Envoyer un email",
          icon: Send,
          onSelect: actions.onEmail,
          disabled: multi || !actions.hasEmail,
        },
        {
          id: "call",
          label: "Appeler",
          icon: Phone,
          onSelect: actions.onCall,
          disabled: multi || !actions.hasPhone,
        },
      ],
    },
    {
      id: "qualif",
      label: "Qualification",
      items: [
        ...(actions.onSequence
          ? [
              {
                id: "sequence",
                label: "Ajouter à une séquence",
                icon: Send,
                onSelect: actions.onSequence,
              },
            ]
          : []),
        ...(actions.onEnrich
          ? [{ id: "enrich", label: "Enrichir", icon: Sparkles, onSelect: actions.onEnrich }]
          : []),
        {
          id: "save",
          label: actions.isSaved ? "Retirer des favoris" : "Ajouter aux favoris",
          icon: Bookmark,
          onSelect: actions.onSave,
        },
      ],
    },
    ...(actions.lists?.length && actions.onAddToList
      ? [
          {
            id: "lists",
            label: "Ranger dans une liste",
            items: actions.lists.slice(0, 8).map((l) => ({
              id: `list-${l.id}`,
              label: l.name,
              icon: FileSpreadsheet,
              onSelect: () => actions.onAddToList!(l.id),
            })),
          },
        ]
      : []),
    {
      id: "utils",
      label: "Copier / exporter",
      items: [
        {
          id: "copy-email",
          label: "Copier l'email",
          icon: Copy,
          onSelect: actions.onCopyEmail,
          disabled: !actions.hasEmail,
        },
        {
          id: "export",
          label: "Exporter CSV",
          icon: Download,
          onSelect: actions.onExport,
        },
      ],
    },
    {
      id: "danger",
      items: [
        {
          id: "delete",
          label: "Supprimer",
          icon: Trash2,
          tone: "danger",
          onSelect: actions.onDelete,
        },
      ],
    },
  ];
}

export type SettingsMenuProps = {
  prefs: PeoplePreferences;
  onChange: (patch: Partial<PeoplePreferences>) => void;
};

export function SettingsMenu({ prefs, onChange }: SettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const WIDTH = 320;
  const computeStyle = useCallback(() => {
    if (!triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const spaceBelow = vh - r.bottom - 8;
    const spaceAbove = r.top - 8;
    const openUp = spaceBelow < 400 && spaceAbove > spaceBelow;

    setStyle({
      position: "fixed",
      top: openUp ? undefined : r.bottom + 6,
      bottom: openUp ? vh - r.top + 6 : undefined,
      left: Math.max(8, Math.min(r.left, vw - WIDTH - 8)),
      width: WIDTH,
      maxHeight: Math.min(520, openUp ? spaceAbove - 4 : spaceBelow - 4),
      zIndex: 9999,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    computeStyle();
    const onResize = () => computeStyle();
    const onScroll = () => computeStyle();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, computeStyle]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (triggerRef.current?.contains(t)) return;
      if (panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Paramètres d'affichage"
        title="Paramètres d'affichage"
        className={cn(
          "pointer-events-auto grid size-9 md:size-10 shrink-0 place-items-center rounded-full",
          "border border-border bg-background text-foreground",
          "shadow-[0_8px_24px_-8px_color-mix(in_oklab,var(--foreground)_25%,transparent)]",
          "hover:bg-surface active:translate-y-[1px] transition-all",
          open && "border-primary/50 bg-primary/5 text-primary",
        )}
      >
        <Settings className="size-4 md:size-[15px]" />
      </button>

      {open &&
        style &&
        createPortal(
          <div
            ref={panelRef}
            style={style}
            className="overflow-y-auto rounded-xl border border-border bg-popover p-3 shadow-2xl animate-in fade-in-0 zoom-in-95"
          >
            <TileGroup label="Vue">
              <VisualTile
                label="Tableau"
                active={prefs.view === "table"}
                onClick={() => onChange({ view: "table" })}
              >
                {[6, 17, 28, 39].map((y) => (
                  <rect key={y} x="6" y={y} width="100" height="6" rx="2" />
                ))}
              </VisualTile>
              <VisualTile
                label="Cartes"
                active={prefs.view === "cards"}
                onClick={() => onChange({ view: "cards" })}
              >
                {[6, 58].map((x) =>
                  [4, 26].map((y) => (
                    <rect key={`${x}-${y}`} x={x} y={y} width="48" height="18" rx="4" />
                  )),
                )}
              </VisualTile>
            </TileGroup>

            <TileGroup label="Espacement des lignes">
              <VisualTile
                label="Aéré"
                active={prefs.density === "comfortable"}
                onClick={() => onChange({ density: "comfortable" })}
              >
                {[6, 21, 36].map((y) => (
                  <rect key={y} x="6" y={y} width="100" height="7" rx="2" />
                ))}
              </VisualTile>
              <VisualTile
                label="Serré"
                active={prefs.density === "compact"}
                onClick={() => onChange({ density: "compact" })}
              >
                {[4, 11, 18, 25, 32, 39].map((y) => (
                  <rect key={y} x="6" y={y} width="100" height="4" rx="1.5" />
                ))}
              </VisualTile>
            </TileGroup>

            <TileGroup label="Colonnes du tableau" columns={3}>
              {(
                [
                  ["showSignals", "Signaux", 0],
                  ["showScores", "Scores", 1],
                  ["showStages", "Étapes", 2],
                ] as const
              ).map(([key, label, col]) => (
                <VisualTile
                  key={key}
                  label={label}
                  active={prefs[key]}
                  onClick={() => onChange({ [key]: !prefs[key] })}
                  toggle
                >
                  {[0, 1, 2].map((c) => (
                    <rect
                      key={c}
                      x={8 + c * 33}
                      y="6"
                      width="28"
                      height="36"
                      rx="3"
                      className={c === col ? "text-primary" : undefined}
                      fill="currentColor"
                      opacity={c === col ? 1 : 0.6}
                    />
                  ))}
                </VisualTile>
              ))}
            </TileGroup>

            <TileGroup label="Affichage">
              <VisualTile
                label="Décideurs connus"
                active={!prefs.hideKnownPeople}
                onClick={() => onChange({ hideKnownPeople: !prefs.hideKnownPeople })}
                toggle
              >
                {[18, 46, 74].map((cx) => (
                  <circle key={cx} cx={cx} cy="18" r="9" />
                ))}
                {[18, 46, 74].map((x) => (
                  <rect key={x} x={x - 12} y="32" width="24" height="5" rx="2" />
                ))}
              </VisualTile>
              <VisualTile
                label="Tableaux encadrés"
                active={prefs.tablesInOwnContainer}
                onClick={() => onChange({ tablesInOwnContainer: !prefs.tablesInOwnContainer })}
                toggle
              >
                <rect
                  x="6"
                  y="4"
                  width="100"
                  height="18"
                  rx="4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <rect
                  x="6"
                  y="26"
                  width="100"
                  height="18"
                  rx="4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <rect x="14" y="11" width="60" height="4" rx="2" />
                <rect x="14" y="33" width="60" height="4" rx="2" />
              </VisualTile>
            </TileGroup>
          </div>,
          document.body,
        )}
    </>
  );
}

function SegBtn({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: LucideIcon;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-2 py-1 text-[11px] rounded-md transition-colors inline-flex items-center justify-center gap-1",
        active
          ? "bg-background shadow-sm text-foreground font-medium"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="size-3" />
      {label}
    </button>
  );
}

function ToggleRow({
  label,
  icon: Icon,
  active,
  onToggle,
}: {
  label: string;
  icon: LucideIcon;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface"
    >
      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span
        className={cn(
          "grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
          active ? "border-primary bg-primary text-primary-foreground" : "border-border",
        )}
      >
        {active && (
          <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor">
            <path d="M2 6l3 3 5-6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    </button>
  );
}

export { Bookmark, Mail, Phone, Trash2, Minus, Plus, Users, UserRound };
export type { PeopleView, PeopleDensity };

function TileGroup({
  label,
  columns = 2,
  children,
}: {
  label: string;
  columns?: 2 | 3;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4 last:mb-0">
      <p className="mb-2 text-xs font-medium text-muted-foreground">{label}</p>
      <div className={cn("grid gap-2", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {children}
      </div>
    </div>
  );
}

/** Choix illustré : un petit dessin montre l'effet, plutôt qu'un nom seul. */
function VisualTile({
  label,
  active,
  onClick,
  toggle,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  /** Interrupteur (marche/arrêt) plutôt que choix exclusif. */
  toggle?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...(toggle ? { "aria-pressed": active } : { "aria-checked": active, role: "radio" })}
      className={cn(
        "flex flex-col gap-2 rounded-xl border p-2 text-left text-xs transition-colors",
        active
          ? "border-primary bg-primary/5 font-medium text-foreground"
          : "border-border text-muted-foreground hover:bg-surface hover:text-foreground",
      )}
    >
      <svg
        aria-hidden
        viewBox="0 0 112 48"
        fill="currentColor"
        className={cn("h-auto w-full", active ? "text-primary/50" : "text-foreground/20")}
      >
        {children}
      </svg>
      {label}
    </button>
  );
}
