import { describe, expect, it } from "vitest";

import { COMMAND_EXAMPLES } from "./agent-commands";
import { autoPlan, candidates, planTurn, supervise } from "./agent-supervisor";

const plan = (text: string) => autoPlan(supervise(text));

describe("superviseur", () => {
  it("affiche la carte sans modèle", () => {
    expect(plan("affiche la carte")).toEqual([{ type: "open_map" }]);
  });

  it("ouvre le Tableur sans modèle", () => {
    expect(plan("ouvre le tableur")).toEqual([{ type: "open_sheet" }]);
  });

  it("range dans une liste puis exporte", () => {
    expect(plan("mets les prospects dans la liste Lyon puis exporte en csv")).toEqual([
      { type: "to_list", name: "Lyon" },
      { type: "export_csv", list: "Lyon" },
    ]);
  });

  it("ne crée pas de prospects quand on les ajoute à une liste", () => {
    expect(plan("ajoute les prospects à la liste Clients chauds")).toEqual([
      { type: "to_list", name: "Clients chauds" },
    ]);
  });

  it("ne note rien pour une demande sans action", () => {
    expect(supervise("bonjour")).toEqual([]);
    expect(plan("bonjour")).toBeNull();
  });

  it("laisse le modèle décider quand un paramètre manque", () => {
    expect(plan("trouve des agences web")).toBeNull();
    expect(candidates(supervise("trouve des agences web"))).toContain("search");
  });

  it("passe au modèle une relance à rédiger", () => {
    expect(plan("prépare une relance pour mes prospects")).toBeNull();
    expect(candidates(supervise("prépare une relance pour mes prospects"))).toContain("mail_draft");
  });

  it("n'appelle pas le modèle quand le superviseur est sûr", async () => {
    const calls: (string[] | null)[] = [];
    const fake = async (allowed: string[] | null) => {
      calls.push(allowed);
      return { reply: "faux", commands: [] };
    };
    const turn = await planTurn("affiche la carte", fake);
    expect(calls).toEqual([]);
    expect(turn).toMatchObject({ source: "supervisor", commands: [{ type: "open_map" }] });
  });

  it("donne toutes les commandes quand rien n'est reconnu (« fais-le alors »)", async () => {
    const calls: (string[] | null)[] = [];
    const fake = async (allowed: string[] | null) => {
      calls.push(allowed);
      return { reply: "ok", commands: [] };
    };
    await planTurn("fais le alors", fake);
    expect(calls).toEqual([null]);
  });

  it("comprend « intègre-les à ma page de prospects »", () => {
    expect(candidates(supervise("trouve des prospects et intègre les a ma page de prospect"))).toContain(
      "create_prospects",
    );
  });

  it("appelle le faux modèle avec les seuls candidats", async () => {
    const calls: (string[] | null)[] = [];
    const fake = async (allowed: string[] | null) => {
      calls.push(allowed);
      return { reply: "Je prépare la relance.", commands: [] };
    };
    const turn = await planTurn("prépare une relance pour mes prospects", fake);
    expect(calls).toEqual([["mail_draft"]]);
    expect(turn).toMatchObject({ source: "model", reply: "Je prépare la relance." });
  });

  it("n'écrit rien de plus que demandé (phrases piège)", () => {
    expect(plan("crée une liste Lyon et mets-y les prospects")).toEqual([
      { type: "to_list", name: "Lyon" },
    ]);
    expect(plan("trouve des entreprises exportatrices à Lyon")?.map((c) => c.type)).toEqual([
      "search",
    ]);
    // Une liste range des prospects : avec « entreprises », le modèle tranche.
    expect(plan("ajoute les entreprises à la liste Lyon")).toBeNull();
  });

  it("laisse le modèle répondre à une relance de l'agent", async () => {
    const calls: (string[] | null)[] = [];
    const turn = await planTurn(
      "Oui, à Bordeaux",
      async (allowed) => {
        calls.push(allowed);
        return { reply: "", commands: [] };
      },
      { followUp: true },
    );
    expect(calls).toEqual([null]);
    expect(turn.source).toBe("model");
  });

  it("exécute sans modèle les exemples du chat", () => {
    const types = (text: string) => plan(text)?.map((c) => c.type);
    for (const [text, expected] of COMMAND_EXAMPLES) expect(types(text), text).toEqual(expected);
  });

  it("ne garde que 5 candidats au plus", () => {
    const text = "carte tableur liste csv mails enrichis rédige un mail trouve à Lyon";
    expect(candidates(supervise(text)).length).toBeLessThanOrEqual(5);
  });
});
