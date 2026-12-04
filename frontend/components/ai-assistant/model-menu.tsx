// frontend/components/ai-assistant/model-menu.tsx
// Bouton « Opus 5.5 Moyen » sous le champ de saisie et son menu : modèles de l'IA choisie,
// effort (sous-menu), « Plus de modèles » (sous-menu). Tout s'adapte à l'IA : Claude, ChatGPT,
// Gemini… n'ont ni les mêmes modèles ni les mêmes réglages. Avec deux IA (recherche + travail),
// un onglet permet de régler l'une puis l'autre.

"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Info } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { useSettingsOptional } from "@/components/settings/settings-context";
import { modelsFor, resolveEffort, resolveModel, type ModelDef } from "./ai-models";
import { AI_BRANDS, getBrand, type AiRole, type ModelConfig } from "./model-selector-types";
import { BrandLogo } from "./provider-logos";

const ROLE_LABEL: Record<AiRole, string> = { research: "Recherche", work: "Travail" };
const MENU_W = 340;
const FLY_W = 320;

function Badge({ badge }: { badge: NonNullable<ModelDef["badge"]> }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
        badge.tone === "credits" && "bg-secondary text-muted-foreground",
        badge.tone === "retiring" && "bg-secondary text-muted-foreground",
        badge.tone === "new" && "bg-primary/10 text-primary",
      )}
    >
      <Info className="size-3 shrink-0" />
      <span className="truncate">{badge.label}</span>
    </span>
  );
}

export function ModelMenu({
  config,
  onChange,
  className,
  modelsOnly = false,
}: {
  config: ModelConfig;
  onChange: (next: ModelConfig) => void;
  className?: string;
  /** Agent IA : une seule IA, choisie ici avec son modèle ; pas d’effort. */
  modelsOnly?: boolean;
}) {
  const settings = useSettingsOptional();
  const single = modelsOnly || !!config.single || config.team.research === config.team.work;
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<AiRole>("work");
  const [fly, setFly] = useState<null | "effort" | "more">(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ right: number; bottom: number; width: number } | null>(null);
  const [flyPos, setFlyPos] = useState<{ left: number; top: number } | "inline" | null>(null);
  const rowRefs = useRef<Record<string, HTMLElement | null>>({});

  const activeRole: AiRole = single ? "work" : role;
  const brandId = config.team[activeRole];
  const brand = getBrand(brandId);
  const catalog = modelsFor(brandId);
  const choice = config.models?.[activeRole] ?? {};
  const model = resolveModel(brandId, choice.model);
  const effort = resolveEffort(brandId, choice.effort);

  const label = (r: AiRole) => {
    const b = config.team[r];
    const m = resolveModel(b, config.models?.[r]?.model);
    return m.short ?? m.name;
  };
  const effortOf = (r: AiRole) => resolveEffort(config.team[r], config.models?.[r]?.effort);

  const update = (patch: { model?: string; effort?: string }) => {
    const next = { ...choice, ...patch };
    const models =
      single && !modelsOnly
        ? { research: next, work: next }
        : { ...config.models, [activeRole]: next };
    onChange({ ...config, models });
  };

  // Position du menu : au-dessus du bouton, aligné sur son bord droit.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btnRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(MENU_W, window.innerWidth - 16);
      const right = Math.max(
        8,
        Math.min(window.innerWidth - r.right, window.innerWidth - width - 8),
      );
      setPos({ right, bottom: window.innerHeight - r.top + 8, width });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  // Position du sous-menu : à droite du menu, sinon à gauche, sinon dans le menu.
  useLayoutEffect(() => {
    if (!fly) {
      setFlyPos(null);
      return;
    }
    const menu = menuRef.current?.getBoundingClientRect();
    const row = rowRefs.current[fly]?.getBoundingClientRect();
    if (!menu || !row) return;
    const w = Math.min(FLY_W, window.innerWidth - 16);
    const left =
      menu.right + 6 + w <= window.innerWidth - 8
        ? menu.right + 6
        : menu.left - 6 - w >= 8
          ? menu.left - 6 - w
          : null;
    if (left === null) {
      setFlyPos("inline");
      return;
    }
    const fh = flyRef.current?.offsetHeight ?? 260;
    const top = Math.max(8, Math.min(row.top - 8, window.innerHeight - fh - 8));
    setFlyPos({ left, top });
  }, [fly, pos, activeRole]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        menuRef.current?.contains(t) ||
        flyRef.current?.contains(t) ||
        btnRef.current?.contains(t)
      )
        return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (fly) setFly(null);
      else setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, fly]);

  useEffect(() => {
    if (!open) setFly(null);
  }, [open]);

  const main = catalog.models.filter((m) => !m.more);
  const more = catalog.models.filter((m) => m.more);
  const moreSelected = more.some((m) => m.id === model.id);

  const modelRow = (m: ModelDef, compact = false) => {
    const selected = m.id === model.id;
    return (
      <button
        key={m.id}
        type="button"
        role="menuitemradio"
        aria-checked={selected}
        onClick={() => {
          update({ model: m.id });
          setFly(null);
        }}
        className="flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-secondary/70"
      >
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("shrink-0 text-sm", selected ? "font-semibold" : "font-medium")}>
              {m.name}
            </span>
            {m.badge && <Badge badge={m.badge} />}
            {m.badge?.tone === "credits" && settings && (
              <span
                role="link"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  settings.openSettings("billing");
                }}
                className="ml-auto shrink-0 cursor-pointer rounded-md bg-primary/10 px-1.5 py-0.5 text-[10.5px] font-medium text-primary hover:bg-primary/15"
              >
                Acheter des crédits
              </span>
            )}
          </span>
          {m.description && !compact && (
            <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
              {m.description}
            </span>
          )}
        </span>
        {selected && <Check className="mt-0.5 size-4 shrink-0 text-primary" />}
      </button>
    );
  };

  const effortList = catalog.effort && (
    <div className="p-1.5">
      <p className="px-3 pb-2 pt-1.5 text-xs leading-relaxed text-muted-foreground">
        {catalog.effort.help}
      </p>
      {catalog.effort.levels.map((l) => {
        const selected = l.id === effort?.id;
        return (
          <button
            key={l.id}
            type="button"
            role="menuitemradio"
            aria-checked={selected}
            onClick={() => {
              update({ effort: l.id });
              setFly(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-secondary/70"
          >
            <span className={cn(selected ? "font-semibold" : "font-medium")}>{l.label}</span>
            {l.recommended && (
              <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                Recommandé
              </span>
            )}
            {l.warning && (
              <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-400">
                ⚠ {l.warning}
              </span>
            )}
            {selected && <Check className="ml-auto size-4 shrink-0 text-primary" />}
          </button>
        );
      })}
    </div>
  );

  const moreList = (
    <div className="max-h-[min(60vh,420px)] overflow-y-auto p-1.5">
      {more.map((m) => modelRow(m, true))}
    </div>
  );

  const subRow = (id: "effort" | "more", title: string, value?: string) => (
    <button
      ref={(el) => {
        rowRefs.current[id] = el;
      }}
      type="button"
      aria-haspopup="menu"
      aria-expanded={fly === id}
      onClick={() => setFly(fly === id ? null : id)}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-secondary/70",
        fly === id && "bg-secondary/70",
      )}
    >
      <span>{title}</span>
      {value && <span className="ml-auto text-xs font-normal text-muted-foreground">{value}</span>}
      <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground", !value && "ml-auto")} />
    </button>
  );

  const inline = flyPos === "inline" && fly;

  const menu =
    open && pos
      ? createPortal(
          <>
            <div
              ref={menuRef}
              role="menu"
              aria-label="Modèle et effort"
              className="fixed z-[300] overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl animate-[fade-in-up_140ms_ease-out_both]"
              style={{ right: pos.right, bottom: pos.bottom, width: pos.width }}
            >
              {modelsOnly && (
                <div className="flex flex-wrap gap-1 border-b border-border p-2">
                  {AI_BRANDS.filter((b) => b.roles.includes("work")).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={brandId === b.id}
                      onClick={() => {
                        const team = config.single
                          ? { research: b.id, work: b.id }
                          : { ...config.team, work: b.id };
                        onChange({ ...config, team });
                        setFly(null);
                      }}
                      className={cn(
                        "flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors",
                        brandId === b.id
                          ? "bg-secondary font-semibold text-foreground"
                          : "text-muted-foreground hover:bg-secondary/60",
                      )}
                    >
                      <BrandLogo brand={b} size={14} />
                      {b.name}
                    </button>
                  ))}
                </div>
              )}
              {!single && (
                <div className="grid grid-cols-2 gap-1 border-b border-border p-1.5">
                  {(["research", "work"] as const).map((r) => {
                    const b = getBrand(config.team[r]);
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setRole(r);
                          setFly(null);
                        }}
                        aria-pressed={role === r}
                        className={cn(
                          "flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs transition-colors",
                          role === r
                            ? "bg-secondary font-semibold text-foreground"
                            : "text-muted-foreground hover:bg-secondary/60",
                        )}
                      >
                        <BrandLogo brand={b} size={14} />
                        <span className="truncate">
                          {ROLE_LABEL[r]} · {b.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {inline ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setFly(null)}
                    className="flex w-full items-center gap-1.5 border-b border-border px-3 py-2.5 text-sm font-medium hover:bg-secondary/60"
                  >
                    <ChevronLeft className="size-4" />
                    {fly === "effort" ? catalog.effort?.title : "Plus de modèles"}
                  </button>
                  {fly === "effort" ? effortList : moreList}
                </div>
              ) : (
                <div className="p-1.5">
                  {main.map((m) => modelRow(m))}
                  {((catalog.effort && !modelsOnly) || more.length > 0) && (
                    <div className="mx-2 my-1.5 h-px bg-border" />
                  )}
                  {catalog.effort &&
                    !modelsOnly &&
                    subRow("effort", catalog.effort.title, effort?.label)}
                  {more.length > 0 &&
                    subRow("more", "Plus de modèles", moreSelected ? model.name : undefined)}
                  {catalog.note && !modelsOnly && (
                    <>
                      <div className="mx-2 my-1.5 h-px bg-border" />
                      <p className="px-3 pb-1.5 pt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {catalog.note}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            {fly && flyPos && flyPos !== "inline" && (
              <div
                ref={flyRef}
                role="menu"
                aria-label={fly === "effort" ? catalog.effort?.title : "Plus de modèles"}
                className="fixed z-[301] overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl animate-[fade-in-up_120ms_ease-out_both]"
                style={{
                  left: flyPos.left,
                  top: flyPos.top,
                  width: Math.min(FLY_W, window.innerWidth - 16),
                }}
              >
                {fly === "effort" ? effortList : moreList}
              </div>
            )}
          </>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={modelsOnly ? "Modèle" : "Modèle et effort"}
        className={cn(
          "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-secondary/70",
          open && "bg-secondary/70",
          className,
        )}
      >
        {single ? (
          <>
            <span className="truncate font-medium text-foreground">{label("work")}</span>
            {!modelsOnly && effortOf("work") && (
              <span className="shrink-0 text-muted-foreground">{effortOf("work")!.label}</span>
            )}
          </>
        ) : (
          <>
            <span
              className="flex shrink-0 items-center gap-0.5"
              title=""
              aria-label={`Recherche : ${getBrand(config.team.research).name} ${label("research")}`}
            >
              <BrandLogo brand={getBrand(config.team.research)} size={12} />
              <span className="text-muted-foreground/50">+</span>
              <BrandLogo brand={getBrand(config.team.work)} size={12} />
            </span>
            <span className="truncate font-medium text-foreground">{label("work")}</span>
            {!modelsOnly && effortOf("work") && (
              <span className="shrink-0 text-muted-foreground">{effortOf("work")!.label}</span>
            )}
          </>
        )}
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {menu}
    </>
  );
}
