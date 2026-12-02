// frontend/components/dashboard/channel-chart.tsx

import { Activity, Calendar, Globe, Linkedin, Mail, Phone } from "@/components/icons";
import { CHART_COLORS, ChartCard } from "@/components/charts/charts";

const CHANNEL_ICONS: Record<string, typeof Mail> = {
  Email: Mail,
  Appels: Phone,
  LinkedIn: Linkedin,
  Web: Globe,
  RDV: Calendar,
};

export function ChannelChart({ channels }: { channels: { channel: string; value: number }[] }) {
  const total = channels.reduce((n, c) => n + c.value, 0);
  const max = Math.max(1, ...channels.map((c) => c.value));

  return (
    <ChartCard
      className="h-full !border-foreground/20 !bg-background"
      title="Canaux d'activité"
      subtitle="Volume d'interactions par canal"
      footer={
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">
            {total.toLocaleString("fr-FR")}
          </span>{" "}
          interactions au total
        </p>
      }
    >
      <ul className="flex h-full flex-col justify-between gap-4">
        {channels.map((c, i) => {
          const Icon = CHANNEL_ICONS[c.channel] ?? Activity;
          return (
            <li key={c.channel} className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-background text-muted-foreground">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.channel}</span>
                  <span className="text-sm font-semibold tabular-nums">
                    {c.value.toLocaleString("fr-FR")}
                  </span>
                  <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">
                    {Math.round((c.value / Math.max(1, total)) * 100)}&nbsp;%
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.round((c.value / max) * 100)}%`,
                      backgroundColor: CHART_COLORS[i % CHART_COLORS.length],
                    }}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}
