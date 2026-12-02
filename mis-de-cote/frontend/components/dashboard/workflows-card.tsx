// frontend/components/dashboard/workflows-card.tsx

import { CHART_COLORS, ChartCard, ChartLegend } from "@/components/charts/charts";
import { OUTLINE_CARD, SeeAll } from "./card-kit";

const SUCCESS_COLOR = CHART_COLORS[2];
const FAILED_COLOR = "var(--destructive)";

export function WorkflowsCard({
  series,
  successRate,
  total,
}: {
  series: { day: string; success: number; failed: number }[];
  successRate: number;
  total: number;
}) {
  const max = Math.max(1, ...series.map((d) => d.success + d.failed));
  const failed = series.reduce((n, d) => n + d.failed, 0);
  const height = (value: number) => `${Math.round((value / max) * 100)}%`;

  return (
    <ChartCard
      className={OUTLINE_CARD}
      title="Exécutions des automatisations"
      actions={<SeeAll to="/app/workflows" />}
      footer={
        <ChartLegend
          items={[
            { label: "Réussies", color: SUCCESS_COLOR },
            { label: "En erreur", color: FAILED_COLOR },
          ]}
        />
      }
    >
      <div className="flex h-full flex-col gap-6">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-3xl font-semibold tabular-nums">
            {total.toLocaleString("fr-FR")}
          </span>
          <span className="text-sm text-muted-foreground">
            sur 7 jours · {`${successRate} %`} réussies · {`${failed} en erreur`}
          </span>
        </p>
        <ul className="flex min-h-40 flex-1 gap-2">
          {series.map((d) => (
            <li
              key={d.day}
              className="flex min-w-0 flex-1 flex-col items-center gap-2"
              title={`${d.day} : ${d.success} réussies, ${d.failed} en erreur`}
            >
              <span className="text-xs font-semibold tabular-nums">{d.success + d.failed}</span>
              <div className="flex w-full max-w-8 flex-1 flex-col justify-end overflow-hidden rounded-lg bg-secondary">
                <div style={{ height: height(d.failed), backgroundColor: FAILED_COLOR }} />
                <div style={{ height: height(d.success), backgroundColor: SUCCESS_COLOR }} />
              </div>
              <span className="text-xs text-muted-foreground">{d.day}</span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}
