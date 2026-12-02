// frontend/lib/__tests__/deals-agenda-cards.test.tsx

import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

import { PipelineCard } from "@/components/dashboard/opportunity-cards";
import { InsightsCard } from "@/components/dashboard/agenda-cards";

describe("cartes Opportunités", () => {
  it("sépare les étapes en cours des affaires closes, sur fond de page", () => {
    const html = renderToStaticMarkup(
      <PipelineCard
        stages={[
          { stage: "proposal", label: "Proposition", count: 2, amount: 30000 },
          { stage: "won", label: "Gagné", count: 1, amount: 12000 },
        ]}
      />,
    );
    expect(html).toContain("!bg-background");
    expect(html).toContain("Proposition");
    expect(html).toContain("30 K€");
    expect(html).toContain("Gagné");
  });
});

describe("carte À traiter maintenant", () => {
  it("relie chaque point à traiter à sa page", () => {
    const html = renderToStaticMarkup(
      <InsightsCard
        insights={[
          {
            id: "i",
            tone: "warning",
            title: "3 prospects à contacter",
            detail: "Score élevé",
            cta: "Voir",
            href: "/app/people",
          },
        ]}
      />,
    );
    expect(html).toContain('href="/app/people"');
    expect(html).toContain("3 prospects à contacter");
    expect(html).toContain("!bg-background");
  });
});
