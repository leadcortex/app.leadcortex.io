// frontend/lib/__tests__/companies-settings.test.tsx

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CompaniesSectionConfig } from "@/components/settings/panels/section-configs";
import {
  readCompanyPreferences,
  summarizeCompanies,
  writeCompanyPreferences,
} from "@/lib/companies/preferences";

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
    dispatchEvent: () => true,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("réglages Entreprises des Paramètres", () => {
  it("changer un réglage garde les autres et se retrouve dans le résumé", () => {
    writeCompanyPreferences({ ...readCompanyPreferences(), showRevenue: false });
    writeCompanyPreferences({ ...readCompanyPreferences(), density: "compact" });
    expect(readCompanyPreferences()).toMatchObject({ showRevenue: false, density: "compact" });
    expect(summarizeCompanies(readCompanyPreferences())).toBe("Compact · 10/page · Toutes");
  });

  it("propose les mêmes options que l'engrenage de la page", () => {
    const html = renderToStaticMarkup(<CompaniesSectionConfig />);
    for (const text of [
      "Intention",
      "Effectif",
      "Chiffre d&#x27;affaires",
      "Contacts liés",
      "suggestions d&#x27;entreprises",
      "Encadrer chaque tableau",
    ])
      expect(html).toContain(text);
  });
});
