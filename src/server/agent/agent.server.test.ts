import { describe, expect, it } from "vitest";

import { buildSystem, keepAllowed } from "./agent.server";

describe("consignes de l'agent", () => {
  it("ne décrit que les commandes autorisées", () => {
    const system = buildSystem(["open_map"]);
    expect(system).toContain("open_map");
    expect(system).not.toContain("mail_draft");
  });

  it("décrit tout quand le superviseur ne filtre pas (fichiers joints)", () => {
    expect(buildSystem(null)).toContain("mail_draft");
  });

  it("ne décrit aucune commande quand rien n'est reconnu", () => {
    const system = buildSystem([]);
    expect(system).not.toContain('"type":"search"');
    expect(system).not.toContain("export_csv");
  });

  it("ignore une commande du modèle hors des commandes autorisées", () => {
    const commands = [{ type: "open_map" as const }, { type: "enrich" as const }];
    expect(keepAllowed(commands, ["open_map"])).toEqual([{ type: "open_map" }]);
    expect(keepAllowed(commands, [])).toEqual([]);
    expect(keepAllowed(commands, null)).toEqual(commands);
  });
});
