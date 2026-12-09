// src/server/assistant/assistant-stream.test.ts
// Ce qui part réellement chez le fournisseur (réseau simulé).

import { afterEach, describe, expect, it, vi } from "vitest";

import { buildMessages, chooseModel, parseAssistantRequest, replyDeltas } from "./assistant.server";

const PNG = Buffer.from("\x89PNG\r\n\x1a\n0000", "latin1").toString("base64");
const PDF = Buffer.from("%PDF-1.7 0000", "latin1").toString("base64");

const answer = (text: string) =>
  new Response(
    `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
    { headers: { "Content-Type": "text/event-stream" } },
  );

const refused = () => Response.json({ error: { message: "unknown model" } }, { status: 404 });

function fakeProvider(...responses: (() => Response)[]) {
  const bodies: { model: string; messages: { content: unknown }[] }[] = [];
  vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    return responses[Math.min(bodies.length, responses.length) - 1]!();
  });
  return bodies;
}

async function run(provider: "OpenAI" | "Google Gemini", files: unknown[] = [], model = "") {
  const input = parseAssistantRequest(JSON.stringify({ prompt: "Lis", files }))!;
  const choice = chooseModel([{ provider, apiKey: "k" }], "chatgpt", model, {})!;
  let text = "";
  for await (const delta of replyDeltas(
    choice,
    "consignes",
    buildMessages(input),
    new AbortController().signal,
  )) {
    text += delta;
  }
  return text;
}

afterEach(() => vi.unstubAllGlobals());

describe("assistant IA : modèle choisi", () => {
  it("prend la clé de la marque choisie, sinon le modèle standard d'une autre clé", () => {
    const keys = [
      { provider: "Anthropic" as const, apiKey: "a" },
      { provider: "OpenAI" as const, apiKey: "o" },
    ];
    expect(chooseModel(keys, "chatgpt", "gpt-5", {})).toMatchObject({
      key: keys[1],
      picked: "gpt-5",
    });
    expect(chooseModel(keys, "claude", "opus-5.5", {})?.picked).toBe("claude-opus-5-5");
    expect(chooseModel(keys, "mistral", "large", {})).toMatchObject({
      key: keys[0],
      picked: "claude-sonnet-5-5",
    });
    expect(chooseModel(keys, "chatgpt", "../x", {})?.picked).toBe("gpt-4.1-mini");
    expect(chooseModel([], "chatgpt", "gpt-5", {})).toBeNull();
    expect(chooseModel([], "chatgpt", "gpt-5", { AI_API_KEY: "s" })?.picked).toBe(
      "gemini-flash-latest",
    );
  });

  it("envoie le modèle choisi", async () => {
    const bodies = fakeProvider(() => answer("ok"));
    expect(await run("OpenAI", [], "gpt-5")).toBe("ok");
    expect(bodies[0]!.model).toBe("gpt-5");
  });

  it("repasse au modèle standard si le choisi est refusé, et le dit", async () => {
    const bodies = fakeProvider(refused, () => answer("ok"));
    const text = await run("OpenAI", [], "gpt-inconnu");
    expect(bodies.map((b) => b.model)).toEqual(["gpt-inconnu", "gpt-4.1-mini"]);
    expect(text).toContain("ok");
    expect(text).toContain("gpt-inconnu indisponible");
  });

  it("remonte l'erreur quand le modèle standard échoue aussi", async () => {
    fakeProvider(refused);
    await expect(run("OpenAI")).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("assistant IA : images et PDF", () => {
  it("donne une consigne à un envoi fait de fichiers seuls", () => {
    const files = [{ name: "photo.png", content: PNG, encoding: "base64" }];
    const input = parseAssistantRequest(JSON.stringify({ prompt: "", files }))!;
    expect(buildMessages(input).at(-1)!.content).toBe("Analyse les fichiers joints.");
  });

  const files = [
    { name: "photo.png", content: PNG, encoding: "base64" },
    { name: "offre.pdf", content: PDF, encoding: "base64" },
  ];

  it("transmet image et PDF à OpenAI", async () => {
    const bodies = fakeProvider(() => answer("ok"));
    await run("OpenAI", files);
    const sent = JSON.stringify(bodies[0]!.messages.at(-1)!.content);
    expect(sent).toContain(`data:image/png;base64,${PNG}`);
    expect(sent).toContain(`data:application/pdf;base64,${PDF}`);
  });

  it("ne transmet pas le PDF à un fournisseur qui ne le lit pas, et le signale au modèle", async () => {
    const bodies = fakeProvider(() => answer("ok"));
    await run("Google Gemini", files);
    const sent = JSON.stringify(bodies[0]!.messages.at(-1)!.content);
    expect(sent).toContain(PNG);
    expect(sent).not.toContain(PDF);
    expect(sent).toContain("offre.pdf");
  });
});
