// frontend/routes/app/analytics/index.tsx

import { createFileRoute } from "@tanstack/react-router";
import {
  CartesianGrid,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useMemo, useState } from "react";

import { AnalyticsSkeleton } from "@/components/skeletons";
import { PageHeader } from "@/components/common/ui-primitives";
import {
  CHART_COLORS,
  ChartTooltip,
  ClientChart,
  GRID_COLOR,
  ScrollFrame,
} from "@/components/charts/charts";
import { DashSection } from "@/components/dashboard/dashboard-section";
import { ChevronDown } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { BreakdownCard } from "@/components/analytics/breakdown-card";
import { ChannelChart } from "@/components/dashboard/channel-chart";
import { TrendChart, type Range } from "@/components/dashboard/dashboard-charts";
import { FunnelCard } from "@/components/dashboard/prospects-cards";
import { SectionDivider } from "@/components/dashboard/section-divider";
import { WorkflowsCard } from "@/components/dashboard/workflows-card";
import { useAppStore } from "@/lib/state/store";
import {
  buyingSignals,
  channelMix,
  emailOutcomes,
  funnelSteps,
  resolveSource,
  visitorIntent,
  volumeSeries,
} from "@/lib/analytics/dashboard-metrics";
import { buildChannels, buildFunnel, workflowHealth } from "@/lib/analytics/dashboard-insights";

export const Route = createFileRoute("/app/analytics/")({
  head: () => ({
    meta: [
      { title: "Analyses · LeadCortex" },
      {
        name: "description",
        content:
          "Analyses LeadCortex : entonnoir de conversion, performance des canaux, signaux d'achat et rendement des automatisations.",
      },
      { property: "og:title", content: "Analyses · LeadCortex" },
      {
        property: "og:description",
        content: "Entonnoir, canaux, signaux et automatisations : ce qui convertit vraiment.",
      },
    ],
  }),
  pendingComponent: () => <AnalyticsSkeleton />,
  component: AnalyticsPage,
});

const RANGE_LABEL: Record<Range, string> = { "7j": "7 jours", "30j": "30 jours", "90j": "90 jours" };

function AnalyticsPage() {
  const store = useAppStore();
  const [range, setRange] = useState<Range>("30j");
  const [showMore, setShowMore] = useState(false);

  const src = useMemo(
    () =>
      resolveSource({
        leads: store.leads,
        tasks: store.tasks,
        deals: store.deals,
        emails: store.emails,
        meetings: store.meetings,
        workflows: store.workflows,
        conversations: store.conversations,
        calls: store.calls,
        visitors: store.visitors,
        sequences: store.sequences as never,
      }),
    [
      store.leads,
      store.tasks,
      store.deals,
      store.emails,
      store.meetings,
      store.workflows,
      store.conversations,
      store.calls,
      store.visitors,
      store.sequences,
    ],
  );

  const volume = useMemo(() => volumeSeries(range), [range]);
  const funnel = useMemo(() => buildFunnel(src.leads), [src.leads]);
  const channels = useMemo(() => buildChannels(src), [src]);
  const outcomes = useMemo(() => emailOutcomes(src.emails), [src.emails]);
  const intents = useMemo(() => visitorIntent(src.visitors), [src.visitors]);
  const health = useMemo(() => workflowHealth(src), [src]);
  const allChannels = useMemo(() => channelMix(src), [src]);
  const conversion = useMemo(() => {
    const steps = funnelSteps(src);
    const base = steps[0]?.value || 1;
    return steps.map((f) => ({ step: f.step, rate: Math.round((f.value / base) * 1000) / 10 }));
  }, [src]);

  const totalLeads = volume.reduce((n, d) => n + d.leads, 0);
  const totalReplies = volume.reduce((n, d) => n + d.replies, 0);
  const replyRate = totalLeads ? Math.round((totalReplies / totalLeads) * 100) : 0;

  return (
    <div className="analytics-flat mx-auto w-full max-w-[1400px] space-y-6 pb-12">
      <PageHeader
        eyebrow="Analyses"
        title="Ce qui convertit."
        description={`${totalLeads.toLocaleString("fr-FR")} prospects sur ${RANGE_LABEL[range]} · ${replyRate} % de réponse`}
      />

      <Section label="Prospection">
        <div className="grid gap-8 xl:grid-cols-12 xl:gap-12">
          <div className="min-w-0 xl:col-span-7">
            <TrendChart range={range} onRangeChange={setRange} />
          </div>
          <div className="min-w-0 xl:col-span-5">
            <FunnelCard steps={funnel} />
          </div>
        </div>
      </Section>

      <Section label="Engagement">
        <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3 xl:gap-12">
          <BreakdownCard title="Résultats des envois" rows={outcomes} total="emails suivis" />
          {channels.length > 0 && <ChannelChart channels={channels} />}
          <BreakdownCard
            title="Intention des visiteurs"
            rows={intents}
            total="visiteurs identifiés"
          />
        </div>
      </Section>

      <Section label="Automatisations et signaux">
        <div className="grid gap-8 xl:grid-cols-12 xl:gap-12">
          <div className="min-w-0 xl:col-span-7">
            <WorkflowsCard
              series={health.series}
              successRate={health.successRate}
              total={health.total}
            />
          </div>
          <div className="min-w-0 xl:col-span-5">
            <BreakdownCard
              title="Signaux à l'origine des réponses"
              rows={buyingSignals}
              percent
            />
          </div>
        </div>
      </Section>

      <div className="mt-12 border-t border-border/60 pt-6">
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={showMore}
          className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {showMore ? "Moins de détails" : "Plus de détails"}
          <ChevronDown className={cn("size-4 transition-transform", showMore && "rotate-180")} />
        </button>
        {showMore && (
          <div className="mt-8">
          <div className="grid gap-8 xl:grid-cols-[1.6fr_1fr] xl:gap-12">
            <DashSection
              title="Taux de passage par étape"
              subtitle="Part des leads initiaux encore présents à chaque étape"
            >
              <ScrollFrame minWidth={520}>
                <ClientChart height={260}>
                  <LineChart data={conversion} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} vertical={false} />
                    <XAxis dataKey="step" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      fontSize={11}
                      unit="%"
                      domain={[0, 100]}
                    />
                    <Tooltip content={<ChartTooltip formatter={(v) => `${v}%`} />} />
                    <Line
                      type="monotone"
                      name="Taux de passage"
                      dataKey="rate"
                      stroke={CHART_COLORS[3]}
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "var(--background)", strokeWidth: 2 }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ClientChart>
              </ScrollFrame>
            </DashSection>

            <DashSection title="Mix des canaux" subtitle="Volume d'interactions par canal">
              <ClientChart height={260}>
                <RadarChart data={allChannels} outerRadius="72%">
                  <PolarGrid stroke={GRID_COLOR} />
                  <PolarAngleAxis dataKey="channel" tick={{ fontSize: 11 }} />
                  <Tooltip content={<ChartTooltip />} />
                  <Radar
                    name="Interactions"
                    dataKey="value"
                    stroke={CHART_COLORS[0]}
                    fill={CHART_COLORS[0]}
                    fillOpacity={0.3}
                  />
                </RadarChart>
              </ClientChart>
            </DashSection>
          </div>

          </div>
        )}
      </div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="space-y-6 pt-6">
      <SectionDivider label={label} />
      {children}
    </section>
  );
}
