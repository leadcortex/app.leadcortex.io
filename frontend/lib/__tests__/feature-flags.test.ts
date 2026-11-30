import { describe, expect, it } from "vitest";
import { PAUSED_ROUTES, pausedFeatureFor } from "@/lib/core/feature-flags";

describe("pausedFeatureFor", () => {
  it("met en pause les modules hors MVP par défaut", () => {
    expect(pausedFeatureFor("/app/enrichment")).toBe("Enrichissement");
    expect(pausedFeatureFor("/app/workflows/abc")).toBe("Workflows");
    expect(pausedFeatureFor("/app/conversations/")).toBe("Conversations");
    expect(PAUSED_ROUTES).toContain("/app/analytics");
  });

  it("laisse passer les pages du MVP", () => {
    for (const path of [
      "/app",
      "/app/people",
      "/app/sequences/new",
      "/app/emails",
      "/app/tasks/1",
      "/app/deals",
    ]) {
      expect(pausedFeatureFor(path)).toBeNull();
    }
  });

  it("ne confond pas un préfixe avec une autre route", () => {
    expect(pausedFeatureFor("/app/formsx")).toBeNull();
    expect(pausedFeatureFor("/app/hubspot")).toBeNull();
  });
});
