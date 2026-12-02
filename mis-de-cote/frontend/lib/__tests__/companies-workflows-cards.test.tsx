// frontend/lib/__tests__/companies-workflows-cards.test.tsx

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

import { AccountsCard, topAccounts } from "@/components/dashboard/accounts-card";
import { WorkflowsCard } from "@/components/dashboard/workflows-card";
import { DASH_SECTIONS } from "@/lib/dashboard/sections";
import type { Company } from "@/lib/data/mock-data";

const company = (name: string, intent: Company["intent"], employees: number) =>
  ({ id: name, name, intent, employees, industry: "Defense", location: "Brest" }) as Company;

describe("section Entreprises", () => {
  it("existe juste après Prospects", () => {
    expect(DASH_SECTIONS.map((s) => s.id).slice(0, 2)).toEqual(["prospects", "companies"]);
  });

  it("met les comptes les plus chauds puis les plus grands en tête", () => {
    const list = [company("A", "cold", 900), company("B", "hot", 10), company("C", "hot", 500)];
    expect(topAccounts(list).map((c) => c.name)).toEqual(["C", "B", "A"]);
    const html = renderToStaticMarkup(<AccountsCard companies={list} />);
    expect(html).toContain('href="/app/companies"');
    expect(html).toContain("Chaude");
    expect(html).toContain("Defense · Brest");
  });
});

describe("carte Workflows", () => {
  it("résume les exécutions et dessine une colonne par jour", () => {
    const html = renderToStaticMarkup(
      <WorkflowsCard
        series={[
          { day: "Lun", success: 30, failed: 10 },
          { day: "Mar", success: 20, failed: 0 },
        ]}
        successRate={83}
        total={60}
      />,
    );
    for (const text of ["Lun", "Mar", "60", "83\u00a0%", "10 en erreur", "height:75%", "height:25%"])
      expect(html).toContain(text);
    expect(html).toContain("!bg-background");
  });
});
