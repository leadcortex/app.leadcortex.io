// frontend/components/analytics/breakdown-card.tsx

import { CHART_COLORS, ChartCard } from "@/components/charts/charts";

type Row = { label: string; value: number };

export function BreakdownCard({
  title,
  rows,
  total,
  percent = false,
  className = "h-full",
}: {
  title: string;
  rows: Row[];
  /** Nom de l'unité affichée en bas avec le total, par exemple « emails ». */
  total?: string;
  /** Les valeurs sont déjà des pourcentages. */
  percent?: boolean;
  className?: string;
}) {
  const sum = rows.reduce((n, r) => n + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const share = (value: number) => (percent ? value : Math.round((value / Math.max(1, sum)) * 100));

  return (
    <ChartCard
      className={className}
      title={title}
      footer={
        total &&
        sum > 0 && (
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold tabular-nums text-foreground">
              {sum.toLocaleString("fr-FR")}
            </span>{" "}
            {total}
          </p>
        )
      }
    >
      {rows.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">Pas encore de données.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((r, i) => (
            <li key={r.label}>
              <div className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate text-sm">{r.label}</span>
                {!percent && (
                  <span className="text-sm font-semibold tabular-nums">
                    {r.value.toLocaleString("fr-FR")}
                  </span>
                )}
                <span
                  className={
                    percent
                      ? "text-sm font-semibold tabular-nums"
                      : "w-12 text-right text-xs tabular-nums text-muted-foreground"
                  }
                >
                  {share(r.value)}&nbsp;%
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.round((r.value / max) * 100)}%`,
                    backgroundColor: CHART_COLORS[i % CHART_COLORS.length],
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}
