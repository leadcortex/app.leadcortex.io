// frontend/components/common/form-kit.tsx
// Briques communes des fiches de création (prospect, entreprise).

import { useId, type ReactNode } from "react";
import { ChevronDown, Save } from "@/components/icons";
import { cn } from "@/lib/core/utils";

export const FORM_INPUT_CLASS =
  "w-full h-11 px-3 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all";

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function FormField({
  label,
  required,
  htmlFor,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  htmlFor?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormCompletion({
  percent,
  requiredFilled,
  requiredTotal,
  optionalFilled,
  optionalTotal,
}: {
  percent: number;
  requiredFilled: number;
  requiredTotal: number;
  optionalFilled: number;
  optionalTotal: number;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          Obligatoires {requiredFilled}/{requiredTotal} · Facultatifs {optionalFilled}/
          {optionalTotal}
        </span>
        <span className="font-semibold tabular-nums text-foreground">{percent} %</span>
      </div>
      <div
        role="progressbar"
        aria-label="Complétion de la fiche"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

/** Groupe de champs facultatifs, fermé par défaut, sans conteneur : un simple filet. */
export function OptionalSection({
  title,
  hint,
  filled,
  total,
  open,
  onToggle,
  children,
}: {
  title: string;
  hint: string;
  filled: number;
  total: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  return (
    <div className="border-b border-border">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="group flex w-full items-center gap-3 rounded-lg px-1 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">{title}</span>
          <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {filled}/{total}
        </span>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-background text-muted-foreground transition-colors group-hover:text-foreground">
          <ChevronDown
            className={cn("size-4 transition-transform duration-150", open && "rotate-180")}
          />
        </span>
      </button>
      <div id={panelId} hidden={!open} className="space-y-4 px-1 pb-6">
        {children}
      </div>
    </div>
  );
}

/** Barre « Annuler / Créer » sous le formulaire, collée en bas sur ordinateur. */
export function FormFooter({
  missing,
  submitting,
  disabled,
  submitLabel,
  onCancel,
}: {
  missing: string[];
  submitting: boolean;
  disabled: boolean;
  submitLabel: string;
  onCancel: () => void;
}) {
  return (
    <div className="z-30 flex flex-wrap items-center justify-end gap-3 bg-background py-3 md:sticky md:bottom-0">
      <p className="mr-auto text-xs text-muted-foreground">
        {missing.length > 0 ? (
          `Il manque : ${missing.join(", ")}`
        ) : (
          <span className="hidden md:inline">Ctrl + S pour enregistrer</span>
        )}
      </p>
      <button
        type="button"
        onClick={onCancel}
        className="h-10 rounded-lg px-4 text-sm text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
      >
        Annuler
      </button>
      <button
        type="submit"
        disabled={submitting || disabled}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {submitting ? (
          <>
            <span className="size-4 animate-spin rounded-full border-2 border-background border-t-transparent" />
            Création…
          </>
        ) : (
          <>
            <Save className="size-4" /> {submitLabel}
          </>
        )}
      </button>
    </div>
  );
}
