// frontend/components/dashboard/opportunity-cards.tsx

import { Link } from "@tanstack/react-router";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { CHART_COLORS, ChartCard, ChartTooltip, ClientChart } from "@/components/charts/charts";
import { CompanyLogo } from "@/components/company-logo";
import type { PipelineStage } from "@/components/dashboard/dashboard-charts";
import { formatCompactEuroFr } from "@/lib/analytics/dashboard-insights";
import { formatEuro, STAGE_LABELS } from "@/lib/analytics/dashboard-metrics";
import type { Deal } from "@/lib/data/mock-data";
import { cn } from "@/lib/core/utils";
import { EmptyLine, OUTLINE_CARD, ROW_LINK, SeeAll } from "./card-kit";

const isClosed = (stage: Deal["stage"]) => stage === "won" || stage === "lost";

export function PipelineCard({ stages }: { stages: PipelineStage[] }) {
  const open = stages.filter((s) => !isClosed(s.stage));
  const closed = stages.filter((s) => isClosed(s.stage));
  const openTotal = open.reduce((n, s) => n + s.amount, 0);
  const openCount = open.reduce((n, s) => n + s.count, 0);
  const color = (i: number) => CHART_COLORS[i % CHART_COLORS.length];

  return (
    <ChartCard
      className={OUTLINE_CARD}
      title="Pipeline par étape"
      footer={
        closed.length > 0 && (
          <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {closed.map((s) => (
              <span key={s.stage}>
                {s.label} · {s.count}
                <span className="ml-2 font-semibold tabular-nums text-foreground">
                  {formatCompactEuroFr(s.amount)}
                </span>
              </span>
            ))}
          </p>
        )
      }
    >
      <div className="@container">
        <div className="grid items-center gap-6 @md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <div className="relative">
            <ClientChart height={208}>
              <PieChart>
                <Tooltip
                  content={
                    <ChartTooltip formatter={(v) => `${Number(v).toLocaleString("fr-FR")} €`} />
                  }
                />
                <Pie
                  data={open}
                  dataKey="amount"
                  nameKey="label"
                  innerRadius="72%"
                  outerRadius="96%"
                  paddingAngle={3}
                  cornerRadius={6}
                  startAngle={90}
                  endAngle={-270}
                  stroke="none"
                >
                  {open.map((s, i) => (
                    <Cell key={s.stage} fill={color(i)} />
                  ))}
                </Pie>
              </PieChart>
            </ClientChart>
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="text-center">
                <p className="text-2xl font-semibold tabular-nums">
                  {formatCompactEuroFr(openTotal)}
                </p>
                <p className="text-xs text-muted-foreground">{openCount} en cours</p>
              </div>
            </div>
          </div>

          <ul className="divide-y divide-border">
            {open.map((s, i) => (
              <li key={s.stage} className="flex items-center gap-3 py-3">
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: color(i) }}
                />
                <span className="min-w-0 flex-1 truncate text-sm">{s.label}</span>
                <span className="w-6 text-right text-xs tabular-nums text-muted-foreground">
                  {s.count}
                </span>
                <span className="w-16 text-right text-sm font-semibold tabular-nums">
                  {formatCompactEuroFr(s.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </ChartCard>
  );
}
