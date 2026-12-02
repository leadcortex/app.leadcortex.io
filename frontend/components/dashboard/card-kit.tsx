// frontend/components/dashboard/card-kit.tsx

import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "@/components/icons";
import type { Insight } from "@/lib/analytics/dashboard-insights";

// Carte au fond de la page : seuls le contour et les éléments se voient.
export const OUTLINE_CARD = "h-full !border-foreground/20 !bg-background";

export const ROW_LINK =
  "flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/[0.04]";

export function SeeAll({ to }: { to: Insight["href"] }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground transition-colors hover:text-foreground"
    >
      Voir tout <ArrowUpRight className="size-3" />
    </Link>
  );
}

export function EmptyLine({ children }: { children: string }) {
  return <p className="py-8 text-center text-xs text-muted-foreground">{children}</p>;
}
