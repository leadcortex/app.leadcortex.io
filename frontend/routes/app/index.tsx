// frontend/routes/app/index.tsx

import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { Settings } from "@/components/icons";

import { PageHeader } from "@/components/common/ui-primitives";
import { EmptyDashboard } from "@/components/onboarding/empty-dashboard";
import { WelcomeSkeleton } from "@/components/skeletons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChannelChart } from "@/components/dashboard/channel-chart";
import {
  FunnelCard,
  PrioritiesCard,
  ScoreCard,
  SignalsCard,
} from "@/components/dashboard/prospects-cards";
import { AccountsCard } from "@/components/dashboard/accounts-card";
import { WorkflowsCard } from "@/components/dashboard/workflows-card";
import { DashboardHero } from "@/components/dashboard/dashboard-hero";
import { SectionsCustomizer } from "@/components/dashboard/sections-customizer";
import {
  TrendChart,
  type Range,
} from "@/components/dashboard/dashboard-charts";
import { InsightsCard, MeetingsCard, TasksCard } from "@/components/dashboard/agenda-cards";
import { DealsCard, PipelineCard } from "@/components/dashboard/opportunity-cards";
import type { Company } from "@/lib/data/mock-data";
import { useAppStore } from "@/lib/state/store";
import { getOnboardingSnapshot } from "@/lib/onboarding";
import { useCurrentUser } from "@/hooks/use-current-user";
import { pipelineByStage, resolveSource } from "@/lib/analytics/dashboard-metrics";
import {
  buildChannels,
  buildFunnel,
  buildInsights,
  buildKpis,
  buildScoreBuckets,
  workflowHealth,
} from "@/lib/analytics/dashboard-insights";
import { getHotSignals, getTopPriorityLeads } from "@/lib/analytics/dashboard-metrics-people";
import { getGreeting } from "@/lib/dashboard/greeting";
import { buildSections } from "@/lib/dashboard/layout";
import { DASH_SECTIONS, useSectionsPrefs, type DashSectionId } from "@/lib/dashboard/sections";
import { SectionDivider } from "@/components/dashboard/section-divider";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/")({
  head: () => ({
    meta: [
      { title: "Dashboard — LeadCortex" },
      {
        name: "description",
        content:
          "Vue d'ensemble LeadCortex : pipeline, automatisations, priorités du jour et prospects.",
      },
      { property: "og:title", content: "Dashboard — LeadCortex" },
    ],
  }),
  pendingComponent: () => <WelcomeSkeleton />,
  component: DashboardRoute,
});

function DashboardRoute() {
  const store = useAppStore();

  const snapshot = useMemo(
    () =>
      getOnboardingSnapshot({
        leads: store.leads,
        companies: store.companies,
        sequences: store.sequences,
        workflows: store.workflows,
        deals: store.deals,
      }),
    [store.leads, store.companies, store.sequences, store.workflows, store.deals],
  );

  if (!store.hydrated) return <WelcomeSkeleton />;
  if (snapshot.level === "empty") return <EmptyDashboard />;

  return <DashboardPage />;
}

type DashData = {
  range: Range;
  setRange: (r: Range) => void;
  src: ReturnType<typeof resolveSource>;
  stages: ReturnType<typeof pipelineByStage>;
  funnel: ReturnType<typeof buildFunnel>;
  scores: ReturnType<typeof buildScoreBuckets>;
  channels: ReturnType<typeof buildChannels>;
  health: ReturnType<typeof workflowHealth>;
  insights: ReturnType<typeof buildInsights>;
  priorities: ReturnType<typeof getTopPriorityLeads>;
  signals: ReturnType<typeof getHotSignals>;
  companies: Company[];
  toggleTask: (id: string) => void;
};

type WidgetSize = 5 | 6 | 7 | 12;

type WidgetDef = {
  id: string;
  label: string;
  size: WidgetSize;
  section: DashSectionId;
  visible: (d: DashData) => boolean;
  render: (d: DashData) => ReactNode;
};

const WIDGETS: WidgetDef[] = [
  {
    id: "scores",
    label: "Qualité des prospects",
    size: 5,
    section: "prospects",
    visible: (d) => d.scores.buckets.some((b) => b.value > 0),
    render: (d) => <ScoreCard buckets={d.scores.buckets} unscored={d.scores.unscored} />,
  },
  {
    id: "priorities",
    label: "Prospects prioritaires",
    size: 7,
    section: "prospects",
    visible: () => true,
    render: (d) => <PrioritiesCard leads={d.priorities} />,
  },
  {
    id: "funnel",
    label: "Entonnoir de conversion",
    size: 7,
    section: "prospects",
    visible: (d) => d.funnel[0]?.count > 0,
    render: (d) => <FunnelCard steps={d.funnel} />,
  },
  {
    id: "signals",
    label: "Signaux chauds",
    size: 5,
    section: "prospects",
    visible: (d) => d.signals.length > 0,
    render: (d) => <SignalsCard groups={d.signals} />,
  },
  {
    id: "accounts",
    label: "Comptes à suivre",
    size: 7,
    section: "companies",
    visible: (d) => d.companies.length > 0,
    render: (d) => <AccountsCard companies={d.companies} />,
  },
  {
    id: "trend",
    label: "Volume de prospection",
    size: 7,
    section: "engagement",
    visible: () => true,
    render: (d) => <TrendChart range={d.range} onRangeChange={d.setRange} />,
  },
  {
    id: "channels",
    label: "Canaux d'activité",
    size: 5,
    section: "engagement",
    visible: (d) => d.channels.length > 0,
    render: (d) => <ChannelChart channels={d.channels} />,
  },
  {
    id: "pipeline",
    label: "Pipeline par étape",
    size: 5,
    section: "deals",
    visible: (d) => d.stages.length > 0,
    render: (d) => <PipelineCard stages={d.stages} />,
  },
  {
    id: "deals",
    label: "Opportunités récentes",
    size: 7,
    section: "deals",
    visible: (d) => d.src.deals.length > 0,
    render: (d) => <DealsCard deals={d.src.deals} />,
  },
  {
    id: "workflows",
    label: "Exécutions des automatisations",
    size: 7,
    section: "workflows",
    visible: (d) => d.health.total > 0,
    render: (d) => (
      <WorkflowsCard
        series={d.health.series}
        successRate={d.health.successRate}
        total={d.health.total}
      />
    ),
  },
  {
    id: "insights",
    label: "À traiter maintenant",
    size: 5,
    section: "agenda",
    visible: (d) => d.insights.length > 0,
    render: (d) => <InsightsCard insights={d.insights} />,
  },
  {
    id: "tasks",
    label: "Tâches",
    size: 5,
    section: "agenda",
    visible: (d) => d.src.tasks.length > 0,
    render: (d) => <TasksCard tasks={d.src.tasks} onToggle={d.toggleTask} />,
  },
  {
    id: "meetings",
    label: "Prochains rendez-vous",
    size: 7,
    section: "agenda",
    visible: (d) => d.src.meetings.length > 0,
    render: (d) => <MeetingsCard meetings={d.src.meetings} />,
  },
];

const SECTION_ILLUSTRATIONS: Partial<Record<DashSectionId, string>> = {
  companies: "/images/dashboard/illustration-entreprises.svg",
  // Provisoire : l'illustration des clés API, en attendant celle des workflows.
  workflows: "/images/app/api-keys.svg",
};

const SPAN_CLASS: Record<number, string> = {
  5: "@4xl:col-span-5",
  6: "@4xl:col-span-6",
  7: "@4xl:col-span-7",
  12: "@4xl:col-span-12",
};

type PlacedWidget = { widget: WidgetDef; span: 5 | 6 | 7 | 12 };

function packRows(items: WidgetDef[]): PlacedWidget[] {
  const placed: PlacedWidget[] = [];
  let row: WidgetDef[] = [];
  let used = 0;

  const flush = () => {
    if (row.length === 1) {
      placed.push({ widget: row[0], span: 12 });
    } else if (row.length === 2) {
      const [a, b] = row;
      const free = 12 - a.size - b.size;
      const spanA = (a.size + Math.ceil(free / 2)) as 5 | 6 | 7;
      placed.push({ widget: a, span: spanA }, { widget: b, span: (12 - spanA) as 5 | 6 | 7 });
    }
    row = [];
    used = 0;
  };

  for (const w of items) {
    if (used + w.size > 12) flush();
    row.push(w);
    used += w.size;
    if (used >= 12) flush();
  }
  flush();
  return placed;
}

function DashboardSectionBlock({
  id,
  label,
  widgets,
  data,
}: {
  id: DashSectionId;
  label: string;
  widgets: WidgetDef[];
  data: DashData;
}) {
  const alone = widgets.length === 1;
  const illustration = SECTION_ILLUSTRATIONS[id];
  const placed = packRows(widgets);

  return (
    <div className="space-y-6 pt-6">
      <SectionDivider label={label} />
      {alone ? (
        <div className="@container min-w-0">
          <div className="grid grid-cols-1 items-center gap-6 @2xl:grid-cols-12">
            <div className="min-w-0 self-stretch @2xl:col-span-7">
              {widgets[0]!.render(data)}
            </div>
            <div className="@2xl:col-span-5">
              {illustration ? (
                <img src={illustration} alt="" className="mx-auto h-auto w-full max-w-72" />
              ) : (
                <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-border p-6">
                  <p className="text-xs text-muted-foreground">Illustration à venir</p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        placed.length > 0 && (
          <div className="@container min-w-0">
            <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-12 @4xl:gap-6">
              {placed.map(({ widget, span }) => (
                <div key={widget.id} className={cn("min-w-0", SPAN_CLASS[span])}>
                  {widget.render(data)}
                </div>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}

function DashboardPage() {
  const store = useAppStore();
  const { toggleTask } = store;
  const user = useCurrentUser();
  const [range, setRange] = useState<Range>("7j");
  const { prefs, showAll } = useSectionsPrefs();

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

  const kpis = useMemo(() => buildKpis(src), [src]);
  const data = useMemo<DashData>(
    () => ({
      range,
      setRange,
      src,
      stages: pipelineByStage(src.deals),
      funnel: buildFunnel(src.leads),
      scores: buildScoreBuckets(src.leads),
      channels: buildChannels(src),
      health: workflowHealth(src),
      insights: buildInsights(src),
      priorities: getTopPriorityLeads(src.leads, 5),
      signals: getHotSignals(src.leads, 4),
      companies: store.companies,
      toggleTask,
    }),
    [range, src, store.companies, toggleTask],
  );

  const sections = buildSections(
    WIDGETS.filter((w) => w.visible(data)),
    prefs,
    {},
  );

  const todayLabel = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const description =
    data.insights.length > 0
      ? `${data.insights.length} point${data.insights.length > 1 ? "s" : ""} demande${data.insights.length > 1 ? "nt" : ""} votre attention aujourd'hui.`
      : "Tout est à jour : voici l'état de votre activité.";

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1400px] space-y-6 pb-10">
      <PageHeader
        eyebrow={todayLabel}
        title={`${getGreeting(new Date())}, ${user.firstName}.`}
        description={description}
        actions={
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Personnaliser"
                title="Personnaliser"
                className="ml-auto grid size-10 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground shadow-float transition-colors hover:bg-surface data-[state=open]:border-primary/50 data-[state=open]:text-primary"
              >
                <Settings className="size-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="max-h-[70dvh] w-80 overflow-y-auto p-3">
              <SectionsCustomizer />
            </PopoverContent>
          </Popover>
        }
      />

      <DashboardHero items={kpis} />

      {sections.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-muted-foreground">
            {prefs.hidden.length === DASH_SECTIONS.length
              ? "Toutes les sections sont masquées."
              : "Les sections affichées n'ont pas encore de données."}
          </p>
          {prefs.hidden.length > 0 && (
            <button
              type="button"
              onClick={showAll}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium transition-colors hover:bg-surface"
            >
              Tout réafficher
            </button>
          )}
        </div>
      )}

      {sections.map((section) => (
        <DashboardSectionBlock
          key={section.id}
          id={section.id}
          label={section.label}
          widgets={section.widgets}
          data={data}
        />
      ))}
    </div>
  );
}
