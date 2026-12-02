// frontend/components/dashboard/agenda-cards.tsx

import { Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Circle } from "@/components/icons";
import { ChartCard } from "@/components/charts/charts";
import type { Insight, Tone } from "@/lib/analytics/dashboard-insights";
import type { Meeting, Task } from "@/lib/data/mock-data";
import { cn } from "@/lib/core/utils";
import { EmptyLine, OUTLINE_CARD, ROW_LINK, SeeAll } from "./card-kit";

const TASKS_SHOWN = 5;
const MEETINGS_SHOWN = 4;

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

export function TasksCard({
  tasks,
  onToggle,
}: {
  tasks: Task[];
  onToggle: (id: string) => void;
}) {
  return (
    <ChartCard className="h-full" title="Tâches" actions={<SeeAll to="/app/tasks" />}>
      <ul className="divide-y divide-border">
        {tasks.slice(0, TASKS_SHOWN).map((t) => (
          <li key={t.id} className="flex min-h-14 items-center gap-3 py-2">
            <button
              type="button"
              onClick={() => onToggle(t.id)}
              className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-primary"
              aria-label={t.done ? "Marquer à faire" : "Marquer terminée"}
            >
              {t.done ? (
                <CheckCircle2 className="size-5 text-primary" />
              ) : (
                <Circle className="size-5" />
              )}
            </button>
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "truncate text-sm font-medium",
                  t.done && "text-muted-foreground line-through",
                )}
              >
                {t.title}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {t.contact} · {t.due}
              </p>
            </div>
            {t.priority === "high" && !t.done && (
              <span className="shrink-0 text-xs font-medium text-destructive">Prioritaire</span>
            )}
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

export function MeetingsCard({ meetings }: { meetings: Meeting[] }) {
  return (
    <ChartCard
      className="h-full"
      title="Prochains rendez-vous"
      actions={<SeeAll to="/app/meetings" />}
    >
      {meetings.length === 0 ? (
        <EmptyLine>Aucun rendez-vous planifié.</EmptyLine>
      ) : (
        <ul className="divide-y divide-border">
          {meetings.slice(0, MEETINGS_SHOWN).map((m) => (
            <li key={m.id}>
              <Link to="/app/meetings" className={ROW_LINK}>
                <div className="w-20 shrink-0">
                  <p className="text-sm font-semibold tabular-nums">{m.time}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.date}</p>
                </div>
                <div className="min-w-0 flex-1 border-l-2 border-primary pl-3">
                  <p className="truncate text-sm font-medium">{m.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {m.with} · {m.company}
                  </p>
                </div>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {m.duration}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}
