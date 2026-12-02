// frontend/components/dashboard/accounts-card.tsx

import { Link } from "@tanstack/react-router";
import { ChartCard } from "@/components/charts/charts";
import { CompanyLogo } from "@/components/company-logo";
import type { Company } from "@/lib/data/mock-data";
import { cn } from "@/lib/core/utils";
import { ROW_LINK, SeeAll } from "./card-kit";

const ACCOUNTS_SHOWN = 5;

const INTENT: Record<Company["intent"], { label: string; rank: number; className: string }> = {
  hot: { label: "Chaude", rank: 0, className: "text-primary font-medium" },
  warm: { label: "Tiède", rank: 1, className: "text-foreground" },
  cold: { label: "Froide", rank: 2, className: "text-muted-foreground" },
};

export function topAccounts(companies: Company[], limit = ACCOUNTS_SHOWN): Company[] {
  return [...companies]
    .sort((a, b) => INTENT[a.intent].rank - INTENT[b.intent].rank || b.employees - a.employees)
    .slice(0, limit);
}

export function AccountsCard({ companies }: { companies: Company[] }) {
  return (
    <ChartCard
      className="h-full"
      title="Comptes à suivre"
      actions={<SeeAll to="/app/companies" />}
    >
      <ul className="divide-y divide-border">
        {topAccounts(companies).map((c) => (
          <li key={c.id}>
            <Link to="/app/companies" className={ROW_LINK}>
              <span className="grid size-9 shrink-0 place-items-center">
                <CompanyLogo name={c.name} size={32} className="rounded-lg" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {c.industry} · {c.location}
                </p>
              </div>
              <span className={cn("shrink-0 text-xs", INTENT[c.intent].className)}>
                {INTENT[c.intent].label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
