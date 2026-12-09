import { describe, expect, it } from "vitest";

import { parseAgentReply, ruleBasedCommands } from "./agent";
import { describeCommands } from "./agent-commands";

describe("parseAgentReply", () => {
  it("garde les commandes connues et ignore le reste", () => {
    const plan = parseAgentReply({
      reply: "Je cherche.",
      commands: [
        { type: "search", query: "agences web à Lyon" },
        { type: "mail_send", to: "x@y.fr" },
        { type: "create_prospects" },
      ],
    });
    expect(plan?.commands.map((c) => c.type)).toEqual(["search", "create_prospects"]);
  });

  it("refuse une réponse vide ou illisible", () => {
    expect(parseAgentReply(null)).toBeNull();
    expect(parseAgentReply({ reply: "", commands: [] })).toBeNull();
  });
});

describe("ruleBasedCommands", () => {
  const types = (text: string) => ruleBasedCommands(text).map((c) => c.type);

  it("cherche puis crée les prospects", () => {
    expect(types("Trouve des agences web à Lyon et crée les prospects")).toEqual([
      "search",
      "create_prospects",
    ]);
  });

  it("ne prend pas l’action suivante pour une ville", () => {
    expect(ruleBasedCommands("Trouve des agences web à Lyon et crée les prospects")[0]).toEqual({
      type: "search",
      query: "Trouve des agences web à Lyon",
    });
  });

  it("ouvre la messagerie sur les non lus", () => {
    expect(ruleBasedCommands("Montre mes mails non lus")).toEqual([
      { type: "mail_search", query: "is:unread" },
    ]);
  });

  it("ne déclenche rien sans demande reconnue", () => {
    expect(types("bonjour")).toEqual([]);
  });
});

describe("dictionnaire de commandes", () => {
  it("accepte to_list avec un nom et refuse to_list sans nom", () => {
    const plan = parseAgentReply({
      reply: "",
      commands: [{ type: "to_list", name: "Lyon" }, { type: "to_list" }, { type: "open_map" }],
    });
    expect(plan?.commands).toEqual([{ type: "to_list", name: "Lyon" }, { type: "open_map" }]);
  });

  it("ne décrit au modèle que les commandes demandées", () => {
    const text = describeCommands(["open_map"]);
    expect(text).toContain("open_map");
    expect(text).not.toContain("search");
  });
});

describe("questions de l'agent", () => {
  it("garde les questions valides et ignore les autres", () => {
    const plan = parseAgentReply({
      reply: "",
      questions: [{ q: "Quelle ville ?", options: ["Lyon", "Paris"] }, { options: [] }, 3],
    });
    expect(plan?.questions).toEqual([
      { q: "Quelle ville ?", options: ["Lyon", "Paris"], multiple: false },
    ]);
  });
});
