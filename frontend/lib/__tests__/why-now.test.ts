import { expect, test } from "vitest";

import { buildHookPrompt } from "../people/why-now";

test("le prompt d'accroche cite le fait et sa source, sans rien d'autre", () => {
  const prompt = buildHookPrompt("ACME", {
    kind: "capital",
    label: "Capital",
    date: "2026-09-02",
    summary: "Augmentation de capital.",
    url: "https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:B1",
  });
  expect(prompt).toContain("l'entreprise ACME");
  expect(prompt).toContain("Capital, publié le 2 sept. 2026. Augmentation de capital.");
  expect(prompt).toContain("Source officielle : https://www.bodacc.fr/");
});
