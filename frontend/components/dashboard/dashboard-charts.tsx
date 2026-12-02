// frontend/components/dashboard/dashboard-charts.tsx

import { useId, useMemo } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AXIS_STYLE,
  CHART_COLORS,
  ChartCard,
  ChartLegend,
  ChartTooltip,
  ClientChart,
  GRID_COLOR,
  RangeToggle,
  ScrollFrame,
} from "@/components/charts/charts";
import { volumeSeries, type STAGE_LABELS } from "@/lib/analytics/dashboard-metrics";
import { halfDelta } from "@/lib/analytics/dashboard-insights";
import { cn } from "@/lib/core/utils";

export type Range = "7j" | "30j" | "90j";

function Stat({ label, value, delta }: { label: string; value: string; delta?: number }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase leading-snug tracking-[0.12em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="whitespace-nowrap font-display text-2xl leading-none tabular-nums md:text-[28px]">
          {value}
        </span>
        {delta !== undefined && delta !== 0 && (
          <span
            className={cn(
              "whitespace-nowrap font-mono text-[11px] font-semibold tabular-nums",
              delta > 0 ? "text-success" : "text-destructive",
            )}
          >
            {delta > 0 ? "+" : ""}
            {delta}&nbsp;%
          </span>
        )}
      </p>
    </div>
  );
}

export function TrendChart({
  range,
  onRangeChange,
}: {
  range: Range;
  onRangeChange: (r: Range) => void;
}) {
  const uid = useId().replace(/:/g, "");
  const data = useMemo(() => volumeSeries(range), [range]);

  const totals = useMemo(() => {
    const sum = (k: "leads" | "enriched" | "replies" | "meetings") =>
      data.reduce((n, d) => n + d[k], 0);
    const leads = sum("leads");
    const replies = sum("replies");
    return {
      leads,
      replies,
      meetings: sum("meetings"),
      replyRate: leads > 0 ? Math.round((replies / leads) * 100) : 0,
      leadsDelta: halfDelta(data.map((d) => d.leads)),
      repliesDelta: halfDelta(data.map((d) => d.replies)),
    };
  }, [data]);

  return (
    <ChartCard
      className="h-full"
      title="Volume de prospection"
      actions={<RangeToggle value={range} onChange={(v) => onRangeChange(v as Range)} />}
      footer={
        <ChartLegend
          items={[
            { label: "Prospects", color: CHART_COLORS[0] },
            { label: "Enrichis", color: CHART_COLORS[2] },
            { label: "Réponses", color: CHART_COLORS[1] },
          ]}
        />
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat
          label="Prospects"
          value={totals.leads.toLocaleString("fr-FR")}
          delta={totals.leadsDelta}
        />
        <Stat
          label="Réponses"
          value={totals.replies.toLocaleString("fr-FR")}
          delta={totals.repliesDelta}
        />
        <Stat label="Taux de réponse" value={`${totals.replyRate}\u00a0%`} />
        <Stat label="Rendez-vous" value={totals.meetings.toLocaleString("fr-FR")} />
      </div>

      <ScrollFrame
        minWidth={Math.max(560, data.length * 72)}
        label="Volume de prospection, défilement horizontal"
      >
        <ClientChart height={260}>
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
            <defs>
              <linearGradient id={`trend-leads-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CHART_COLORS[0]} stopOpacity={0.34} />
                <stop offset="100%" stopColor={CHART_COLORS[0]} stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id={`trend-enriched-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CHART_COLORS[2]} stopOpacity={0.2} />
                <stop offset="100%" stopColor={CHART_COLORS[2]} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 4" stroke={GRID_COLOR} vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_STYLE} dy={6} />
            <YAxis tickLine={false} axisLine={false} width={44} tick={AXIS_STYLE} />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: GRID_COLOR, strokeWidth: 1.5 }} />
            <Area
              type="monotone"
              name="Prospects"
              dataKey="leads"
              stroke={CHART_COLORS[0]}
              strokeWidth={2.5}
              fill={`url(#trend-leads-${uid})`}
              activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--background)" }}
            />
            <Area
              type="monotone"
              name="Enrichis"
              dataKey="enriched"
              stroke={CHART_COLORS[2]}
              strokeWidth={1.75}
              strokeDasharray="5 4"
              fill={`url(#trend-enriched-${uid})`}
              activeDot={{ r: 3.5, strokeWidth: 2, stroke: "var(--background)" }}
            />
            <Line
              type="monotone"
              name="Réponses"
              dataKey="replies"
              stroke={CHART_COLORS[1]}
              strokeWidth={2.5}
              dot={{ r: 2.5, strokeWidth: 0, fill: CHART_COLORS[1] }}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--background)" }}
            />
          </ComposedChart>
        </ClientChart>
      </ScrollFrame>
    </ChartCard>
  );
}

export type PipelineStage = {
  stage: keyof typeof STAGE_LABELS;
  label: string;
  count: number;
  amount: number;
};
