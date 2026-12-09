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
  Layers,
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  /** Nouvelle liste qui contient la sélection. */
  onNewList?: () => void;
  /** Pages de « Tous les prospects » : « Déplacer vers › Page N ». */
  pageCount?: number;
  currentPage?: number;
  onMoveToPage?: (page: number) => void;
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
    {
      id: "ranger",
      label: "Ranger",
      items: [
        ...(actions.onMoveToPage && (actions.pageCount ?? 0) > 0
          ? [
              {
                id: "move-page",
                label: "Déplacer vers",
                icon: Layers,
                onSelect: () => {},
                children: [
                  ...Array.from({ length: actions.pageCount! }, (_, i) => ({
                    id: `page-${i}`,
                    label: `Page ${i + 1}${i === actions.currentPage ? " (actuelle)" : ""}`,
                    onSelect: () => actions.onMoveToPage!(i),
                  })),
                  {
                    id: "page-new",
                    label: "Nouvelle page",
                    icon: Plus,
                    separatorBefore: true,
                    onSelect: () => actions.onMoveToPage!(actions.pageCount!),
                  },
                ],
              },
            ]
          : []),
        ...(actions.onAddToList || actions.onNewList
          ? [
              {
                id: "lists",
                label: "Ajouter à une liste",
                icon: FileSpreadsheet,
                onSelect: () => {},
                children: [
                  ...(actions.lists ?? []).map((l) => ({
                    id: `list-${l.id}`,
                    label: l.name,
                    onSelect: () => actions.onAddToList?.(l.id),
                  })),
                  ...(actions.onNewList
                    ? [
                        {
                          id: "list-new",
                          label: "Nouvelle liste",
                          icon: Plus,
                          separatorBefore: !!actions.lists?.length,
                          onSelect: actions.onNewList,
                        },
                      ]
                    : []),
                ],
              },
            ]
          : []),
      ],
    },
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
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Paramètres d'affichage"
        title="Paramètres d'affichage"
        className={cn(
          "pointer-events-auto grid size-9 md:size-10 shrink-0 place-items-center rounded-full",
          "border border-border bg-background text-foreground",
          "shadow-[0_8px_24px_-8px_color-mix(in_oklab,var(--foreground)_25%,transparent)]",
          "hover:bg-surface transition-colors",
          open && "border-primary/50 bg-primary/5 text-primary",
        )}
      >
        <Settings className="size-4 md:size-[15px]" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Affichage des prospects</DialogTitle>
          </DialogHeader>
          <div className="max-h-[70dvh] overflow-y-auto pr-1">
            <PeopleSettingsPanel prefs={prefs} onChange={onChange} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Réglages illustrés de la page Prospects : modale sur ordinateur, feuille sur mobile. */
export function PeopleSettingsPanel({
  prefs,
  onChange,
  mobile,
}: SettingsMenuProps & { mobile?: boolean }) {
  return (
    <div className="space-y-6">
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

      {!mobile && (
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
      )}

      {!mobile && (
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
      )}

      <TileGroup label="Sections">
        <VisualTile
          label="Suggestion de prospects"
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
      </TileGroup>
    </div>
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
      <div
        className={cn(
          "grid gap-2",
          columns === 3
            ? "[grid-template-columns:repeat(3,minmax(0,1fr))]"
            : "[grid-template-columns:repeat(2,minmax(0,1fr))]",
        )}
      >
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
