// frontend/lib/__tests__/dashboard-customizer.test.tsx

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SectionsCustomizer } from "@/components/dashboard/sections-customizer";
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

  it("ne propose pas les sections des modules en pause", () => {
    const html = renderToStaticMarkup(<SectionsCustomizer />);
    expect(html).not.toContain('data-section="agenda"');
    expect(html).not.toContain('data-section="deals"');
  });

  it("résume le nombre de sections affichées", () => {
    expect(summarizeSections(toggleSection(DEFAULT_SECTIONS_PREFS, "engagement"))).toBe(
      "2/3 sections affichées",
    );
  });
});
