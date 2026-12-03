// frontend/components/ai-assistant/model-selector.tsx

import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronDown, Cpu, Key, Settings as SettingsIcon } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { useApiKeys } from "@/hooks/use-api-keys";
import {
  AI_BRANDS,
  AiBrand,
  AiBrandInfo,
  DEFAULT_MODEL_CONFIG,
  MODEL_STORAGE_KEY,
  ModelConfig,
  SelectionType,
  brandsForRole,
  getBrand,
  isModelConfig,
} from "./model-selector-types";
import { BrandLogo } from "./provider-logos";
import { Switch } from "@/components/ui/switch";
import { useOpenApiKeys } from "@/components/settings/open-api-keys";

const CONFIG_CHANGED_EVENT = "lc:model-config-changed";

export function useModelSelector() {
  const [selectedConfig, setSelectedConfig] = useState<ModelConfig>(() => {
    if (typeof window === "undefined") return DEFAULT_MODEL_CONFIG;
    try {
      const saved = window.localStorage.getItem(MODEL_STORAGE_KEY);
      if (!saved) return DEFAULT_MODEL_CONFIG;
      const parsed = JSON.parse(saved);
      return isModelConfig(parsed) ? parsed : DEFAULT_MODEL_CONFIG;
    } catch {
      return DEFAULT_MODEL_CONFIG;
    }
  });

  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<ModelConfig>).detail;
      if (detail && isModelConfig(detail)) setSelectedConfig(detail);
    };
    window.addEventListener(CONFIG_CHANGED_EVENT, onSync);
    return () => window.removeEventListener(CONFIG_CHANGED_EVENT, onSync);
  }, []);

  const updateSelection = (newConfig: ModelConfig) => {
    setSelectedConfig(newConfig);
    try {
      window.localStorage.setItem(MODEL_STORAGE_KEY, JSON.stringify(newConfig));
      window.dispatchEvent(
        new CustomEvent<ModelConfig>(CONFIG_CHANGED_EVENT, { detail: newConfig }),
      );
    } catch (e) {
      console.error("Failed to save model config to localStorage", e);
    }
  };

  return { selectedConfig, updateSelection };
}

interface ModelSelectorProps {
  selectedConfig: ModelConfig;
  onConfigChange: (config: ModelConfig) => void;
  className?: string;
}

function RolePicker({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  options: AiBrandInfo[];
  value: AiBrand;
  onChange: (id: AiBrand) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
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

  const current = options.find((o) => o.id === value) ?? options[0];
  if (!current) return null;

  return (
    <div ref={ref}>
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <div className="relative mt-1">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs transition-colors hover:border-primary/40 focus:outline-none focus:ring-1 focus:ring-primary",
            open && "border-primary/50 ring-1 ring-primary/20",
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0">
              <BrandLogo brand={current} size={14} />
            </span>
            <span className="truncate text-[12px] font-medium">{current.name}</span>
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </button>

        <div
          role="listbox"
          className={cn(
            "absolute left-0 right-0 top-full z-[70] mt-1 max-h-52 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl backdrop-blur-md transition-all duration-150 ease-out",
            open
              ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
              : "pointer-events-none -translate-y-1 scale-95 opacity-0",
          )}
        >
          {options.map((opt) => {
            const isSel = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={isSel}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                  isSel ? "bg-primary/10 text-primary" : "hover:bg-secondary/60 text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0">
                    <BrandLogo brand={opt} size={14} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-medium leading-tight">
                      {opt.name}
                    </span>
                    <span className="block truncate text-[10.5px] leading-tight text-muted-foreground">
                      {opt.description}
                    </span>
                  </span>
                </span>
                {isSel && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-1 text-[10px] leading-snug text-muted-foreground">{hint}</p>
    </div>
  );
}

export function ModelSelector({
  selectedConfig,
  onConfigChange,
  className = "",
}: ModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const openApiKeys = useOpenApiKeys();

  const { usableProviders, hasUsableKey, isReady } = useApiKeys();
  // Onglet affiché : « Ma clé API » s'ouvre même sans clé (on y propose d'en ajouter une).
  const [tab, setTab] = useState<SelectionType>(selectedConfig.type);

  const research = getBrand(selectedConfig.team.research);
  const work = getBrand(selectedConfig.team.work);
  const single = !!selectedConfig.single;

  const poolFor = (role: "research" | "work", m: SelectionType) =>
    brandsForRole(role, m).filter((b) => m === "app" || usableProviders.has(b.providerKey));
  /** IA capables de faire les deux rôles (mode « une seule IA »). */
  const bothPool = (m: SelectionType) =>
    poolFor("work", m).filter((b) => b.roles.includes("research"));

  useEffect(() => {
    if (!isReady || selectedConfig.type !== "user-key" || hasUsableKey) return;
    const researchPool = poolFor("research", "app");
    const workPool = poolFor("work", "app");
    if (researchPool.length === 0 || workPool.length === 0) return;
    onConfigChange({
      ...selectedConfig,
      type: "app",
      team: {
        research: researchPool.some((b) => b.id === selectedConfig.team.research)
          ? selectedConfig.team.research
          : researchPool[0]!.id,
        work: workPool.some((b) => b.id === selectedConfig.team.work)
          ? selectedConfig.team.work
          : workPool[0]!.id,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConfig.type, hasUsableKey, isReady]);

  useEffect(() => {
    if (isOpen) setTab(selectedConfig.type);
  }, [isOpen, selectedConfig.type]);

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  const setMode = (mode: SelectionType) => {
    setTab(mode);
    if (mode === "user-key" && !hasUsableKey) return;
    const researchOptions = single ? bothPool(mode) : poolFor("research", mode);
    const workOptions = single ? bothPool(mode) : poolFor("work", mode);
    if (researchOptions.length === 0 || workOptions.length === 0) {
      toast.error("Aucun modèle compatible avec vos clés API actives.");
      return;
    }
    const nextWork = workOptions.some((b) => b.id === selectedConfig.team.work)
      ? selectedConfig.team.work
      : workOptions[0]!.id;
    const nextResearch = single
      ? nextWork
      : researchOptions.some((b) => b.id === selectedConfig.team.research)
        ? selectedConfig.team.research
        : researchOptions[0]!.id;
    onConfigChange({
      ...selectedConfig,
      type: mode,
      team: { research: nextResearch, work: nextWork },
    });
  };

  const setResearch = (id: AiBrand) =>
    onConfigChange({
      ...selectedConfig,
      team: { ...selectedConfig.team, research: id },
      models: { ...selectedConfig.models, research: {} },
    });
  const setWork = (id: AiBrand) =>
    onConfigChange({
      ...selectedConfig,
      team: single ? { research: id, work: id } : { ...selectedConfig.team, work: id },
      models: single ? { research: {}, work: {} } : { ...selectedConfig.models, work: {} },
    });

  const setSingle = (on: boolean) => {
    const pool = bothPool(selectedConfig.type);
    const brand = pool.some((b) => b.id === selectedConfig.team.work)
      ? selectedConfig.team.work
      : (pool[0]?.id ?? selectedConfig.team.work);
    onConfigChange({
      ...selectedConfig,
      single: on,
      team: on ? { research: brand, work: brand } : { ...selectedConfig.team, work: brand },
      models: on
        ? { research: selectedConfig.models?.work ?? {}, work: selectedConfig.models?.work ?? {} }
        : selectedConfig.models,
    });
  };

  const researchOptions = poolFor("research", selectedConfig.type);
  const workOptions = single ? bothPool(selectedConfig.type) : poolFor("work", selectedConfig.type);
  const needsKey = tab === "user-key" && !hasUsableKey;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-accent/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
      >
        <div className="flex items-center gap-2.5 overflow-hidden">
          <span className="flex shrink-0 items-center gap-1">
            {single ? (
              <BrandLogo brand={work} size={16} />
            ) : (
              <>
                <BrandLogo brand={research} size={16} />
                <span className="text-[10px] text-muted-foreground/60">+</span>
                <BrandLogo brand={work} size={16} />
              </>
            )}
          </span>
          <div className="min-w-0 truncate">
            <span className="block truncate text-[12.5px] font-medium leading-tight">
              {single ? work.name : `${research.name} + ${work.name}`}
            </span>
            <span className="block truncate text-[10.5px] leading-tight text-muted-foreground">
              {single
                ? `${work.providerLabel} · recherche et travail`
                : `${research.providerLabel} · ${work.providerLabel}`}
            </span>
          </div>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            isOpen && "rotate-180",
          )}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 rounded-xl border border-border bg-popover p-3 shadow-xl">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-[11px] font-medium">
            {(
              [
                ["app", "Modèles inclus", Cpu],
                ["user-key", "Ma clé API", Key],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                aria-pressed={tab === id}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-all",
                  tab === id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {needsKey ? (
            <div className="mt-3 flex flex-col items-center px-2 pb-1 text-center">
              <img
                src="/images/app/api-keys.svg"
                alt=""
                aria-hidden
                draggable={false}
                className="h-auto w-full max-w-[200px] select-none"
              />
              <p className="mt-2 text-sm font-semibold">Utilisez votre propre clé</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Branchez votre compte Anthropic, OpenAI, Google ou un autre fournisseur pour
                débloquer plus de modèles avec votre propre quota.
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  openApiKeys();
                }}
                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Key className="size-3.5" /> Ajouter une clé API
              </button>
            </div>
          ) : (
            <>
              {tab === "user-key" && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    openApiKeys();
                  }}
                  className="mt-2.5 flex w-full items-start gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-2 text-left text-[11px] leading-snug text-amber-700 transition-colors hover:bg-amber-500/15 dark:text-amber-400"
                >
                  <SettingsIcon className="mt-px h-3 w-3 shrink-0" />
                  <span>
                    Gérez vos clés dans{" "}
                    <span className="font-semibold underline underline-offset-2">
                      Réglages → Capacités → Mes clés API
                    </span>
                    .
                  </span>
                </button>
              )}

              <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 px-0.5">
                <span className="min-w-0">
                  <span className="block text-[12px] font-medium">Une seule IA</span>
                  <span className="block text-[10.5px] leading-snug text-muted-foreground">
                    La même IA fait la recherche et le travail.
                  </span>
                </span>
                <Switch checked={single} onCheckedChange={setSingle} aria-label="Une seule IA" />
              </label>

              <div className="mt-3 space-y-3">
                {!single && (
                  <RolePicker
                    label="IA de recherche"
                    hint="Collecte, vérifie et synthétise les informations."
                    options={researchOptions}
                    value={selectedConfig.team.research}
                    onChange={setResearch}
                  />
                )}
                <RolePicker
                  label={single ? "IA" : "IA de travail"}
                  hint={
                    single
                      ? "Recherche, analyse et rédige."
                      : "Analyse, rédige et structure les livrables."
                  }
                  options={workOptions}
                  value={selectedConfig.team.work}
                  onChange={setWork}
                />
              </div>
              <p className="mt-3 text-[10.5px] leading-snug text-muted-foreground">
                Le modèle et l&apos;effort de chaque IA se règlent sous le champ de saisie.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
