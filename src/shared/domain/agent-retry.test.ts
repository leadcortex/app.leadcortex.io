import { describe, expect, it } from "vitest";

import type { AgentCommand } from "./agent";
import { giveUpMessage, MAX_ATTEMPTS, runWithRetries } from "./agent-retry";

const search = (query: string): AgentCommand => ({ type: "search", query });

/** Faux exécuteur : une requête réussit si elle contient « à ». Faux modèle : plans successifs. */
function setup(plans: AgentCommand[][], cancelAfter = Infinity) {
  const log: string[] = [];
  let replans = 0;
  return {
    log,
    replans: () => replans,
    deps: {
      runCommand: async (c: AgentCommand) => {
        log.push(c.type === "search" ? c.query : c.type);
        const ok = c.type !== "search" || c.query.includes(" à ");
        return { ok, output: ok ? "ok" : "Aucun lieu trouvé." };
      },
      replan: async () => plans[replans++] ?? [],
      cancelled: () => log.length >= cancelAfter,
    },
  };
}

describe("runWithRetries", () => {
  it("corrige un plan en échec puis réussit", async () => {
    const t = setup([[search("restauration à Lyon"), { type: "open_map" }]]);
    const result = await runWithRetries([search("restauration Lyon")], t.deps);
    expect(result.status).toBe("done");
    expect(result.attempts).toBe(2);
    expect(t.log).toEqual(["restauration Lyon", "restauration à Lyon", "open_map"]);
    expect(t.replans()).toBe(1);
  });

  it("s'arrête après 3 échecs avec ce qui a été essayé", async () => {
    const t = setup([[search("a")], [search("b")], [search("c")]]);
    const result = await runWithRetries([search("x")], t.deps);
    expect(result.status).toBe("gave_up");
    expect(t.log).toEqual(["x", "a", "b"]);
    expect(t.replans()).toBe(MAX_ATTEMPTS - 1);
    const message = giveUpMessage(result);
    expect(message).toContain("3 essais");
    expect(message).toContain("1. search « x » : Aucun lieu trouvé.");
    expect(message).toContain("3. search « b »");
  });

  it("abandonne si le modèle n'a plus de piste", async () => {
    const t = setup([[]]);
    const result = await runWithRetries([search("x")], t.deps);
    expect(result).toMatchObject({ status: "gave_up", attempts: 1 });
    expect(t.replans()).toBe(1);
  });

  it("respecte Stop : plus aucune commande ni relance", async () => {
    const t = setup([[search("a")], [search("b")]], 1);
    const result = await runWithRetries([search("x")], t.deps);
    expect(result.status).toBe("stopped");
    expect(t.log).toEqual(["x"]);
    expect(t.replans()).toBe(0);
  });

  it("ne relance pas quand tout réussit", async () => {
    const t = setup([]);
    const result = await runWithRetries([search("pizzas à Nice")], t.deps);
    expect(result).toMatchObject({ status: "done", attempts: 1 });
    expect(t.replans()).toBe(0);
  });
});
