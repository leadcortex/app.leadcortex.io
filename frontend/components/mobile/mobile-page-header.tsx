// frontend/components/mobile/mobile-page-header.tsx

import type { ReactNode } from "react";
import { ArrowLeft } from "@/components/icons";
import { cn } from "@/lib/core/utils";

export type MobilePageHeaderProps = {
  title: string;
  subtitle?: string;
  onBack?: () => void;

  action?: ReactNode;

  actions?: ReactNode;

  sticky?: boolean;
  className?: string;
  /** Classes de la ligne du titre seulement (ex. place pour des boutons flottants). */
  titleRowClassName?: string;
};

export function MobilePageHeader({
  title,
  subtitle,
  onBack,
  action,
  actions,
  sticky = false,
  className,
  titleRowClassName,
}: MobilePageHeaderProps) {
  return (
    <header
      className={cn(
        "min-w-0 bg-background/95 px-4 py-3 backdrop-blur",
        sticky && "sticky top-0 z-20 border-b border-border/60",
        className,
      )}
    >
      <div className={cn("flex min-w-0 items-center gap-2", titleRowClassName)}>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour"
            className={cn(
              "-ml-2 grid size-11 shrink-0 place-items-center rounded-full",
              "text-foreground transition-colors active:bg-surface",
            )}
          >
            <ArrowLeft className="size-5" strokeWidth={2} />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[20px] font-semibold leading-tight tracking-tight text-foreground">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-0.5 truncate text-[13px] leading-tight text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>

        {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
      </div>

      {actions && <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
