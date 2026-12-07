// src/server/prospects/prospects.boundary.test.ts

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("frontière client / serveur des prospects", () => {
  test("le navigateur n'importe que les fonctions serveur, jamais le module serveur ou le mapper", () => {
    const offenders = sources(join(root, "frontend")).filter((file) =>
      /prospects\.(server|mapper)|prospect-activities\.server|lead-lists\.server|db\/auth-schema|with-user\.server/.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });

  test("les modules internes portent le suffixe .server", () => {
    const names = readdirSync(import.meta.dirname).filter(
      (name) => !/\.(test|itest)\.ts$/.test(name),
    );
    expect(names.sort()).toEqual([
      "lead-lists.functions.ts",
      "lead-lists.server.ts",
      "prospect-activities.server.ts",
      "prospects.functions.ts",
      "prospects.mapper.server.ts",
      "prospects.server.ts",
    ]);
  });
});
