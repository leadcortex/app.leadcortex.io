// frontend/components/enrichment/credits-wallet.tsx

import { Plus } from "@/components/icons";
import { cn } from "@/lib/core/utils";

export function CreditsWallet({
  total,
  used,
  onRecharge,
}: {
  total: number;
  used: number;
  onRecharge: () => void;
}) {
  const remaining = Math.max(0, total - used);
  const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  const isLow = remaining / Math.max(1, total) < 0.2;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        <span
          className={cn(
            "text-2xl font-semibold tabular-nums",
            isLow ? "text-amber-600 dark:text-amber-400" : "text-foreground",
          )}
        >
          {remaining.toLocaleString("fr-FR")}
        </span>{" "}
        restants sur {total.toLocaleString("fr-FR")}
      </p>
      <div
        role="progressbar"
        aria-label="Crédits utilisés"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className={cn("h-full rounded-full", isLow ? "bg-amber-500" : "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {isLow ? "Bientôt à court" : `${used.toLocaleString("fr-FR")} utilisés`}
        </p>
        <button
          type="button"
          onClick={onRecharge}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <Plus className="size-3.5" /> Recharger
        </button>
      </div>
    </div>
  );
}
