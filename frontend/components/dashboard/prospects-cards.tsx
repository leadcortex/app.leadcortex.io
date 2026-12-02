// frontend/components/dashboard/prospects-cards.tsx

import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "@/components/icons";
import { CHART_COLORS, ChartCard } from "@/components/charts/charts";
import { ProspectAvatarBadge } from "@/components/people/people-shared";
import type { FunnelStep, ScoreBucket } from "@/lib/analytics/dashboard-insights";
import type { SignalGroup } from "@/lib/analytics/dashboard-metrics-people";
import type { Lead } from "@/lib/data/mock-data";

const OUTLINE_CARD = "h-full !border-foreground/20 !bg-background";
const SIGNAL_LEADS_SHOWN = 3;

function Avatar({ lead, size }: { lead: Lead; size: number }) {
  return (
    <ProspectAvatarBadge
      name={lead.name}
      avatarUrl={lead.avatarUrl}
      company={lead.company}
      companyLogoUrl={lead.companyLogoUrl}
      size={size}
    />
  );
}

export function PrioritiesCard({ leads }: { leads: Lead[] }) {
  return (
    <ChartCard
      className="h-full"
      title="Prospects prioritaires"
      actions={
        <Link
          to="/app/people"
          className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          Voir tout <ArrowUpRight className="size-3" />
        </Link>
      }
    >
      {leads.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          Aucun prospect prioritaire pour l'instant.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {leads.map((lead) => (
            <li key={lead.id}>
              <Link
                to="/app/people/$id"
                params={{ id: lead.id }}
                className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-background/60"
              >
                <Avatar lead={lead} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{lead.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {lead.title} · {lead.company}
                  </p>
                  {lead.signal && (
                    <p className="truncate text-xs text-primary sm:hidden">{lead.signal}</p>
                  )}
                </div>
                {lead.signal && (
                  <span className="hidden shrink-0 truncate text-xs text-muted-foreground sm:block">
                    {lead.signal}
                  </span>
                )}
                {typeof lead.score === "number" && (
                  <span className="w-8 shrink-0 text-right text-sm font-semibold tabular-nums">
                    {lead.score.toLocaleString("fr-FR", { minimumFractionDigits: 1 })}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

export function scoreTiers(buckets: ScoreBucket[], unscored: number) {
  const sum = (from: number, to: number) =>
    buckets.slice(from, to).reduce((n, b) => n + b.value, 0);
  return [
    { label: "Chauds", range: "8 à 10", value: sum(3, 6), color: CHART_COLORS[0] },
    { label: "Tièdes", range: "6 et 7", value: sum(1, 3), color: CHART_COLORS[1] },
    { label: "Froids", range: "5 et moins", value: sum(0, 1), color: CHART_COLORS[3] },
    {
      label: "Sans score",
      range: "à évaluer",
      value: unscored,
      color: "color-mix(in oklab, var(--muted-foreground) 35%, transparent)",
    },
  ];
}

export function ScoreCard({ buckets, unscored }: { buckets: ScoreBucket[]; unscored: number }) {
  const tiers = scoreTiers(buckets, unscored);
  const total = Math.max(
    1,
    tiers.reduce((n, t) => n + t.value, 0),
  );
  const share = (value: number) => Math.round((value / total) * 100);

  return (
    <ChartCard className={OUTLINE_CARD} title="Qualité des prospects">
      <div className="flex h-full flex-col justify-between gap-6">
        <div>
          <p className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums">{tiers[0]!.value}</span>
            <span className="text-sm text-muted-foreground">avec un score de 8 ou plus</span>
          </p>
          <div aria-hidden className="mt-3 flex h-3 gap-1 overflow-hidden rounded-full">
            {tiers
              .filter((t) => t.value > 0)
              .map((t) => (
                <span key={t.label} style={{ flexGrow: t.value, backgroundColor: t.color }} />
              ))}
          </div>
        </div>
        <ul className="divide-y divide-border">
          {tiers.map((t) => (
            <li key={t.label} className="flex items-center gap-3 py-3 last:pb-0">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: t.color }}
              />
              <span className="min-w-0 flex-1 truncate text-sm">
                <span className="font-medium">{t.label}</span>
                <span className="ml-2 text-xs text-muted-foreground">{t.range}</span>
              </span>
              <span className="text-sm font-semibold tabular-nums">{t.value}</span>
              <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">
                {share(t.value)}&nbsp;%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}

const FUNNEL_COLUMNS =
  "grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_2rem_3rem] items-center gap-3";

export function FunnelCard({ steps }: { steps: FunnelStep[] }) {
  const first = steps[0]?.count ?? 0;
  const overall = first ? Math.round((steps[steps.length - 1]!.count / first) * 100) : 0;

  return (
    <ChartCard
      className={OUTLINE_CARD}
      title="Entonnoir de conversion"
      footer={
        <p className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
          Du premier contact à la signature
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {overall}&nbsp;%
          </span>
        </p>
      }
    >
      <div className="flex h-full flex-col">
        <div aria-hidden className={`${FUNNEL_COLUMNS} text-xs text-muted-foreground`}>
          <span>Étape</span>
          <span />
          <span className="text-right">Total</span>
          <span className="text-right">Passage</span>
        </div>
        <ol className="flex flex-1 flex-col justify-around gap-3 pt-3">
          {steps.map((s) => (
            <li key={s.key} className={FUNNEL_COLUMNS}>
              <span className="truncate text-sm">{s.label}</span>
              <div className="flex h-8 justify-center">
                <div
                  className="h-full rounded-lg"
                  style={{
                    width: `${Math.max(s.share, s.count > 0 ? 4 : 0)}%`,
                    backgroundColor: `color-mix(in oklab, ${CHART_COLORS[0]} ${40 + Math.round(s.share * 0.6)}%, var(--background))`,
                  }}
                />
              </div>
              <span className="text-right text-sm font-semibold tabular-nums">{s.count}</span>
              <span className="text-right text-xs tabular-nums text-muted-foreground">
                {s.conversion === null ? "" : `${s.conversion} %`}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </ChartCard>
  );
}

export function SignalsCard({ groups }: { groups: SignalGroup[] }) {
  return (
    <ChartCard className="h-full" title="Signaux chauds">
      <ul className="divide-y divide-border">
        {groups.map((g) => (
          <li key={g.signal} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-medium">{g.signal}</p>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {g.count} prospect{g.count > 1 ? "s" : ""}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {g.leads.slice(0, SIGNAL_LEADS_SHOWN).map((lead) => (
                <Link
                  key={lead.id}
                  to="/app/people/$id"
                  params={{ id: lead.id }}
                  className="flex max-w-full items-center gap-2 rounded-full border border-border bg-background py-1 pl-1 pr-3 text-xs transition-colors hover:bg-surface"
                >
                  <Avatar lead={lead} size={28} />
                  <span className="truncate">{lead.name}</span>
                </Link>
              ))}
              {g.leads.length > SIGNAL_LEADS_SHOWN && (
                <span className="text-xs text-muted-foreground">
                  +{g.leads.length - SIGNAL_LEADS_SHOWN}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
