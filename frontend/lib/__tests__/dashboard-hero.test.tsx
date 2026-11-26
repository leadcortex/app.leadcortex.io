// frontend/lib/__tests__/dashboard-hero.test.tsx

import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

import { DashboardHero } from "@/components/dashboard/dashboard-hero";

describe("haut de page du Dashboard", () => {
  it("montre l'illustration et un résumé avec un lien par chiffre", () => {
    const html = renderToStaticMarkup(
      <DashboardHero
        items={[
          {
            id: "leads",
            label: "Prospects",
            value: "128",
            hint: "x",
            tone: "primary",
            href: "/app/people",
          },
        ]}
      />,
    );
    expect(html).toContain("/images/dashboard/illustration-accueil.svg");
    expect(html).toContain("128");
    expect(html).toContain('href="/app/people"');
    expect(html).toContain('aria-label="Voir Prospects"');
  });
});
