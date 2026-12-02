// frontend/lib/__tests__/analytics-breakdown.test.tsx

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BreakdownCard } from "@/components/analytics/breakdown-card";

describe("carte de répartition des Analyses", () => {
  it("aligne chaque ligne avec sa valeur, sa part et une barre proportionnelle", () => {
    const html = renderToStaticMarkup(
      <BreakdownCard
        title="Résultats des envois"
        rows={[
          { label: "Envoyés", value: 6 },
          { label: "Répondus", value: 3 },
          { label: "Rejetés", value: 0 },
        ]}
        total="emails"
      />,
    );
    for (const text of ["Envoyés", "Répondus", "67 %", "33 %", "width:100%", "width:50%"])
      expect(html).toContain(text);
    expect(html).toContain(">9</span> emails");
  });

  it("affiche des valeurs déjà en pourcentage sans les recalculer", () => {
    const html = renderToStaticMarkup(
      <BreakdownCard
        title="Signaux d'achat"
        rows={[
          { label: "Levée de fonds", value: 42 },
          { label: "Recrutement", value: 31 },
        ]}
        percent
      />,
    );
    expect(html).toContain("42 %");
    expect(html).toContain("31 %");
    expect(html).not.toContain("57 %");
  });

  it("dit simplement qu'il n'y a pas encore de données", () => {
    const html = renderToStaticMarkup(<BreakdownCard title="Intention" rows={[]} />);
    expect(html).toContain("Pas encore de données.");
  });
});
