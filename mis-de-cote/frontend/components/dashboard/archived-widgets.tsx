// mis-de-cote/frontend/components/dashboard/archived-widgets.tsx
//
// Widgets du tableau de bord retirés pour le MVP (Tâches, Rendez-vous,
// Opportunités). Ils étaient à la fin de
// frontend/components/dashboard/dashboard-widgets.tsx : pour les remettre,
// recoller ce code à la fin de ce fichier (avec les imports d'origine, voir
// l'historique Git) et rajouter leurs entrées dans WIDGETS
// (frontend/routes/app/index.tsx, voir mis-de-cote/README.md).

const TASKS_SHOWN = 6;

export function TasksWidget({
  tasks,
  onToggle,
}: {
  tasks: Task[];
  onToggle: (id: string) => void;
}) {
  const open = tasks.filter((t) => !t.done).length;
  return (
    <ChartCard
      className="h-full"
      title="Tâches"
      subtitle={`${open} à faire sur ${tasks.length}`}
      actions={<SeeAll to="/app/tasks" />}
    >
      <ScrollFrame fit="content" minWidth={380} label="Tâches, défilement horizontal">
        <ul className="space-y-0.5">
          {tasks.slice(0, TASKS_SHOWN).map((t) => (
            <li
              key={t.id}
              className="flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-surface/50"
            >
              <button
                type="button"
                onClick={() => onToggle(t.id)}
                className="shrink-0"
                aria-label={t.done ? "Marquer à faire" : "Marquer terminée"}
              >
                {t.done ? (
                  <CheckCircle2 className="size-4 text-primary" />
                ) : (
                  <Circle className="size-4 text-muted-foreground transition-colors hover:text-primary" />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "whitespace-nowrap text-sm",
                    t.done && "text-muted-foreground line-through",
                  )}
                >
                  {t.title}
                </p>
                <p className="whitespace-nowrap text-xs text-muted-foreground">
                  {t.contact} · {t.due}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-muted-foreground">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    t.priority === "high"
                      ? "bg-destructive"
                      : t.priority === "med"
                        ? "bg-[var(--warning,var(--chart-2))]"
                        : "bg-muted-foreground/40",
                  )}
                />
                {PRIORITY_LABEL[t.priority]}
              </span>
            </li>
          ))}
        </ul>
      </ScrollFrame>
      <MoreLink to="/app/tasks" hidden={tasks.length - TASKS_SHOWN} noun="tâche" />
    </ChartCard>
  );
}

const MEETINGS_SHOWN = 4;

export function MeetingsWidget({ meetings }: { meetings: Meeting[] }) {
  return (
    <ChartCard
      className="h-full"
      title="Prochains rendez-vous"
      actions={<SeeAll to="/app/meetings" />}
    >
      {meetings.length === 0 ? (
        <Empty icon={<Calendar className="size-6" />}>Aucun rendez-vous planifié.</Empty>
      ) : (
        <>
          <ScrollFrame
            fit="content"
            minWidth={400}
            label="Prochains rendez-vous, défilement horizontal"
          >
            <ul className="space-y-1">
              {meetings.slice(0, MEETINGS_SHOWN).map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface/50"
                >
                  <div className="grid min-w-14 shrink-0 place-items-center rounded-lg border border-border bg-surface/50 px-2 py-1.5">
                    <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-primary">
                      {m.date}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums">{m.time}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-nowrap text-sm font-medium">{m.title}</p>
                    <p className="whitespace-nowrap text-xs text-muted-foreground">
                      {m.with} · {m.company}
                    </p>
                  </div>
                  <Badge tone="muted" className="shrink-0 whitespace-nowrap">
                    {m.duration}
                  </Badge>
                </li>
              ))}
            </ul>
          </ScrollFrame>
          <MoreLink
            to="/app/meetings"
            hidden={meetings.length - MEETINGS_SHOWN}
            noun="rendez-vous"
          />
        </>
      )}
    </ChartCard>
  );
}

const DEALS_SHOWN = 5;

const STAGE_TONE: Record<Deal["stage"], "muted" | "primary" | "success" | "destructive"> = {
  qualified: "muted",
  proposal: "muted",
  negotiation: "primary",
  won: "success",
  lost: "destructive",
};

const STAGE_TEXT: Record<Deal["stage"], string> = {
  qualified: "Qualifié",
  proposal: "Proposition",
  negotiation: "Négociation",
  won: "Gagné",
  lost: "Perdu",
};

export function DealsWidget({ deals }: { deals: Deal[] }) {
  return (
    <ChartCard
      className="h-full"
      title="Opportunités récentes"
      subtitle="Montant et probabilité de signature"
      actions={<SeeAll to="/app/deals">Ouvrir le pipeline</SeeAll>}
    >
      <ScrollFrame
        fit="content"
        minWidth={640}
        label="Opportunités récentes, défilement horizontal"
      >
        <ul className="space-y-1">
          {deals.slice(0, DEALS_SHOWN).map((d) => (
            <li key={d.id}>
              <Link to="/app/deals" className={rowClass}>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-nowrap text-sm font-medium">{d.name}</p>
                  <p className="whitespace-nowrap text-xs text-muted-foreground">
                    {d.company} · {d.close}
                  </p>
                </div>
                <div className="flex w-32 shrink-0 items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        d.probability >= 70 ? "bg-success" : "bg-primary",
                      )}
                      style={{ width: `${d.probability}%` }}
                    />
                  </div>
                  <span className="w-10 whitespace-nowrap text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                    {d.probability}&nbsp;%
                  </span>
                </div>
                <Badge tone={STAGE_TONE[d.stage]} className="shrink-0 whitespace-nowrap">
                  {STAGE_TEXT[d.stage]}
                </Badge>
                <span className="min-w-24 shrink-0 whitespace-nowrap text-right font-mono text-sm font-medium tabular-nums">
                  {formatEuro(d.amount)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </ScrollFrame>
      <MoreLink to="/app/deals" hidden={deals.length - DEALS_SHOWN} noun="opportunité" />
    </ChartCard>
  );
}
