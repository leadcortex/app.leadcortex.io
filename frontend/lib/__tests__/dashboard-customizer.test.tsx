// frontend/lib/__tests__/dashboard-customizer.test.tsx

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SectionsCustomizer } from "@/components/dashboard/sections-customizer";
import { DashboardSectionConfig } from "@/components/settings/panels/section-configs";
import {
  DASH_SECTIONS,
  DEFAULT_SECTIONS_PREFS,
  summarizeSections,
  toggleSection,
} from "@/lib/dashboard/sections";

describe("personnalisation du Dashboard", () => {
  it("propose chaque section entière, avec réinitialisation", () => {
    const html = renderToStaticMarkup(<SectionsCustomizer />);
    for (const s of DASH_SECTIONS) expect(html).toContain(`data-section="${s.id}"`);
    expect(html).toContain('aria-label="Masquer Prospects"');
    expect(html).toContain("Réinitialiser");
  });

  it("sert aussi de réglage dans les Paramètres, sans les anciens interrupteurs", () => {
    const html = renderToStaticMarkup(<DashboardSectionConfig />);
    expect(html).toContain('data-section="agenda"');
    expect(html).not.toContain("Derniers enrichis");
  });

  it("résume le nombre de sections affichées", () => {
    expect(summarizeSections(toggleSection(DEFAULT_SECTIONS_PREFS, "deals"))).toBe(
      "4/5 sections affichées",
    );
  });
});
