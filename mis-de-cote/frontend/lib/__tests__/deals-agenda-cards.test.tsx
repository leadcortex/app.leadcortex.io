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

import { DealsCard, PipelineCard } from "@/components/dashboard/opportunity-cards";
import { InsightsCard, MeetingsCard, TasksCard } from "@/components/dashboard/agenda-cards";
import type { Deal, Meeting, Task } from "@/lib/data/mock-data";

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

  it("garde l'essentiel d'une opportunité, sans le nom redondant ni la probabilité", () => {
    const deal: Deal = {
      id: "d1",
      name: "Naval Systems — Founder",
      company: "Naval Systems",
      contact: "Sophie Laurent",
      amount: 48000,
      stage: "negotiation",
      probability: 77,
      close: "12 déc.",
    };
    const html = renderToStaticMarkup(<DealsCard deals={[deal]} />);
    for (const text of ["Naval Systems", "Sophie Laurent", "Négociation", "48"])
      expect(html).toContain(text);
    expect(html).not.toContain("—");
    expect(html).not.toContain("77");
  });
});

describe("cartes Tâches & rendez-vous", () => {
  const task = (id: string, priority: Task["priority"]) =>
    ({
      id,
      title: `Tâche ${id}`,
      type: "call",
      contact: "Camille Roux",
      due: "Demain",
      priority,
      done: false,
    }) as Task;

  it("ne signale que les tâches prioritaires et garde la case à cocher", () => {
    const html = renderToStaticMarkup(
      <TasksCard tasks={[task("a", "high"), task("b", "low")]} onToggle={() => {}} />,
    );
    expect(html.match(/Prioritaire/g)).toHaveLength(1);
    expect(html.match(/aria-label="Marquer terminée"/g)).toHaveLength(2);
    expect(html).not.toContain("Basse");
  });

  it("montre l'heure, le jour et la personne d'un rendez-vous", () => {
    const meeting: Meeting = {
      id: "m1",
      title: "Démo produit",
      with: "Elena Rossi",
      company: "Motive France",
      date: "Demain",
      time: "14:00",
      duration: "45 min",
      type: "demo",
    };
    const html = renderToStaticMarkup(<MeetingsCard meetings={[meeting]} />);
    for (const text of ["14:00", "Demain", "Démo produit", "Elena Rossi", "45 min"])
      expect(html).toContain(text);
  });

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
