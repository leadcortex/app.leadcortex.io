// frontend/lib/__tests__/prospects-cards.test.tsx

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

import {
  FunnelCard,
  PrioritiesCard,
  ScoreCard,
  SignalsCard,
  scoreTiers,
} from "@/components/dashboard/prospects-cards";
import type { Lead } from "@/lib/data/mock-data";

const lead = {
  id: "1",
  name: "Sophie Laurent",
  title: "Directrice",
  company: "Naval Systems",
  companyLogoUrl: "/logo-naval.png",
  score: 9.8,
  signal: "Contrat OTAN",
} as unknown as Lead;

const buckets = ["0–5", "6", "7", "8", "9", "10"].map((label, i) => ({
  label,
  value: [1, 1, 2, 4, 3, 1][i]!,
  hot: i >= 3,
}));

describe("cartes de la section Prospects", () => {
  it("montre le logo de l'entreprise avec l'avatar du prospect prioritaire", () => {
    const html = renderToStaticMarkup(<PrioritiesCard leads={[lead]} />);
    expect(html).toContain('src="/logo-naval.png"');
    expect(html).toContain("Contrat OTAN");
    expect(html).toContain("9,8");
  });

  it("regroupe les scores en niveaux lisibles, sans « 0–5 »", () => {
    expect(scoreTiers(buckets, 3).map((t) => [t.label, t.value])).toEqual([
      ["Chauds", 8],
      ["Tièdes", 3],
      ["Froids", 1],
      ["Sans score", 3],
    ]);
    const html = renderToStaticMarkup(<ScoreCard buckets={buckets} unscored={3} />);
    expect(html).not.toContain("0–5");
    expect(html).toContain("!bg-background");
  });

  it("montre chaque étape de l'entonnoir avec son taux de passage", () => {
    const html = renderToStaticMarkup(
      <FunnelCard
        steps={[
          { key: "Prospects", label: "Prospects", count: 12, share: 100, conversion: null },
          { key: "Contactés", label: "Contactés", count: 9, share: 75, conversion: 75 },
          { key: "Gagnés", label: "Gagnés", count: 3, share: 25, conversion: 33 },
        ]}
      />,
    );
    expect(html).toContain("width:75%");
    expect(html).toContain("33 %");
    expect(html).toContain("25 %</span>");
    expect(html).toContain("!bg-background");
  });

  it("relie chaque signal aux prospects concernés", () => {
    const html = renderToStaticMarkup(
      <SignalsCard groups={[{ signal: "Contrat OTAN", count: 1, leads: [lead] }]} />,
    );
    expect(html).toContain("Sophie Laurent");
    expect(html).toContain('src="/logo-naval.png"');
  });
});
