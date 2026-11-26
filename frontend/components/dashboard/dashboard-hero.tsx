// frontend/components/dashboard/dashboard-hero.tsx

import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "@/components/icons";
import type { DashboardKpi } from "@/lib/analytics/dashboard-insights";

const ILLUSTRATION = "/images/dashboard/illustration-accueil.svg";

function CardLines() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 640 320"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      stroke="currentColor"
      className="pointer-events-none absolute inset-0 size-full text-primary"
    >
      <g strokeOpacity="0.07">
        {[80, 160, 240, 320, 400, 480, 560].map((x) => (
          <path key={x} d={`M${x} 0V320`} />
        ))}
        {[64, 128, 192, 256].map((y) => (
          <path key={y} d={`M0 ${y}H640`} />
        ))}
      </g>
      <g strokeOpacity="0.18">
        <path d="M360 320C440 300 450 210 520 190S610 120 640 40" />
        <path d="M420 320C490 300 500 240 560 220s60-50 80-90" />
        <circle cx="520" cy="190" r="4" />
        <circle cx="560" cy="220" r="4" />
      </g>
    </svg>
  );
}

function CornerFrame() {
  const corner = "pointer-events-none absolute size-4 border-primary/50";
  return (
    <span aria-hidden>
      <span className={`${corner} left-2 top-2 border-l border-t`} />
      <span className={`${corner} right-2 top-2 border-r border-t`} />
      <span className={`${corner} bottom-2 left-2 border-b border-l`} />
      <span className={`${corner} bottom-2 right-2 border-b border-r`} />
    </span>
  );
}

export function DashboardHero({ items }: { items: DashboardKpi[] }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-center gap-6 @3xl:grid-cols-12">
        <img
          src={ILLUSTRATION}
          alt=""
          width={320}
          height={320}
          className="mx-auto h-auto w-full max-w-60 @3xl:col-span-5 @3xl:max-w-80"
        />

        <section
          aria-label="Résumé de l'activité"
          className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 @md:p-6 @3xl:col-span-7"
        >
          <CardLines />
          <CornerFrame />
          <h2 className="relative text-base font-semibold">En bref</h2>
          <ul className="relative mt-2 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-x-4 @md:gap-x-8">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 border-b border-border py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs text-muted-foreground">{item.label}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{item.value}</p>
                </div>
                <Link
                  to={item.href}
                  aria-label={`Voir ${item.label}`}
                  title={`Voir ${item.label}`}
                  className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowUpRight className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
