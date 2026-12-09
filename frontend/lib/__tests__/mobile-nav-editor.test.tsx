// frontend/lib/__tests__/mobile-nav-editor.test.tsx

import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  MobileNavDrilldown,
  MobileNavEditor,
  MobileNavEditorView,
} from "@/components/settings/panels/mobile-nav-editor";
import { DEFAULT_NAV_LAYOUT } from "@/lib/mobile/nav-layout";

const render = (keys: string[], forceBubble = false) =>
  renderToStaticMarkup(
    <MobileNavEditorView
      layout={{ ...DEFAULT_NAV_LAYOUT, header: keys.includes("emails") ? "carte" : "emails", keys, forceBubble }}
      onChange={() => {}}
    />,
  );

describe("MobileNavEditorView", () => {
  const four = ["people", "companies", "home", "enrichment"];

  it("avec 4 sections : retrait désactivé, « Autre » verrouillé en dernier", () => {
    const html = render(four);
    expect(html).toContain('aria-label="Retirer Prospects" disabled=""');
    expect(html.lastIndexOf("data-key=")).toBe(html.indexOf('data-key="other"'));
    expect(html).toContain('aria-label="Ajouter Carte Lead"');
    expect(html).not.toContain('aria-label="Ajouter Emails"');
  });

  it("par défaut : en-tête avec compte, recherche et Emails, « Autre » pour le reste", () => {
    const html = render(DEFAULT_NAV_LAYOUT.keys);
    expect(html.indexOf('data-top="account"')).toBeLessThan(html.indexOf("Recherche"));
    expect(html.indexOf("Recherche")).toBeLessThan(html.indexOf('data-top="emails"'));
    expect(html).toContain('data-key="other"');
    expect(html).toContain('aria-label="Ajouter Enrichissement"');
    const reset = html.split("<button").find((b) => b.includes("Rétablir la barre par défaut"))!;
    expect(reset.split(">")[0]).toContain('disabled=""');
  });

  it("interrupteur de bulle seulement avec 5 sections", () => {
    const BUBBLE = 'aria-label="Mettre la 1re section dans une bulle ronde"';
    expect(render(four)).not.toContain(BUBBLE);
    expect(render(DEFAULT_NAV_LAYOUT.keys)).toContain(BUBBLE);
  });
});

describe("MobileNavEditor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("affiche le réglage enregistré sur l'appareil", () => {
    const stored = { keys: ["emails", "people", "home", "enrichment"], header: "carte" };
    vi.stubGlobal("window", {
      localStorage: { getItem: (k: string) => (k === "lc.layout.mobileNav.v2" ? JSON.stringify(stored) : null) },
    });
    const html = renderToStaticMarkup(<MobileNavEditor />);
    expect(html).toContain('data-key="emails"');
    expect(html).toContain('data-top="carte"');
  });
});

describe("MobileNavDrilldown", () => {
  it("affiche un bouton retour, le titre et l'éditeur", () => {
    const html = renderToStaticMarkup(<MobileNavDrilldown onBack={() => {}} />);
    expect(html).toContain('aria-label="Retour à l&#x27;affichage"');
    expect(html).toContain("Barre de navigation");
    expect(html).toContain('data-key="carte"');
  });
});
