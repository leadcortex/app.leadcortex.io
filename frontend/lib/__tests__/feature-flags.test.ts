import { describe, expect, it } from "vitest";
import { FEATURES, PAUSED_ROUTES, isPausedRoute, pausedFeatureFor } from "@/lib/core/feature-flags";

describe("pausedFeatureFor", () => {
  it("met en pause les modules hors MVP par défaut", () => {
    expect(pausedFeatureFor("/app/enrichment")).toBeNull();
    expect(pausedFeatureFor("/app/workflows/abc")).toBe("Workflows");
    expect(pausedFeatureFor("/app/conversations/")).toBe("Conversations");
    expect(PAUSED_ROUTES).toContain("/app/analytics");
    expect(pausedFeatureFor("/app/deals/42")).toBe("Opportunités");
    expect(pausedFeatureFor("/app/tasks")).toBe("Tâches");
    expect(pausedFeatureFor("/app/sequences/new")).toBeNull();
  });

  it("repère les liens à masquer, même avec paramètres", () => {
    expect(isPausedRoute("/app/hub?tab=tasks")).toBe(true);
    expect(isPausedRoute("/app/people")).toBe(false);
    expect(isPausedRoute(undefined)).toBe(false);
  });

  it("garde l'assistant IA actif par défaut", () => {
    expect(FEATURES.assistant).toBe(true);
  });

  it("laisse passer les pages du MVP", () => {
    for (const path of ["/app", "/app/people", "/app/emails", "/app/sequences", "/app/settings"]) {
      expect(pausedFeatureFor(path)).toBeNull();
    }
  });

  it("ne confond pas un préfixe avec une autre route", () => {
    expect(pausedFeatureFor("/app/formsx")).toBeNull();
    expect(pausedFeatureFor("/app/hubspot")).toBeNull();
  });
});
