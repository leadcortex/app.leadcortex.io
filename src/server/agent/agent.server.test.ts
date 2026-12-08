import { describe, expect, it } from "vitest";

import { buildSystem, keepAllowed } from "./agent.server";

describe("consignes de l'agent", () => {
  it("ne décrit que les commandes autorisées", () => {
    const system = buildSystem(["open_map"]);
    expect(system).toContain("open_map");
    expect(system).not.toContain("mail_draft");
  });

  it("décrit tout sans filtre", () => {
    expect(buildSystem([])).toContain("mail_draft");
  });

  it("ignore une commande du modèle hors des commandes autorisées", () => {
    const commands = [{ type: "open_map" as const }, { type: "enrich" as const }];
    expect(keepAllowed(commands, ["open_map"])).toEqual([{ type: "open_map" }]);
    expect(keepAllowed(commands, [])).toEqual(commands);
  });
});
