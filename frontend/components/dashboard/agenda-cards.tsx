// frontend/components/dashboard/agenda-cards.tsx

import { Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Circle } from "@/components/icons";
import { ChartCard } from "@/components/charts/charts";
import type { Insight, Tone } from "@/lib/analytics/dashboard-insights";
import type { Meeting, Task } from "@/lib/data/mock-data";
import { cn } from "@/lib/core/utils";
import { EmptyLine, OUTLINE_CARD, ROW_LINK, SeeAll } from "./card-kit";

const TONE_DOT: Record<Tone, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-[var(--warning,var(--chart-2))]",
  destructive: "bg-destructive",
};

export function InsightsCard({ insights }: { insights: Insight[] }) {
  return (
    <ChartCard className={OUTLINE_CARD} title="À traiter maintenant">
      <ul className="divide-y divide-border">
        {insights.map((i) => (
          <li key={i.id}>
            <Link to={i.href} className={ROW_LINK}>
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE_DOT[i.tone])} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug">{i.title}</p>
                <p className="text-xs leading-snug text-muted-foreground">{i.detail}</p>
              </div>
              <ArrowRight aria-label={i.cta} className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
