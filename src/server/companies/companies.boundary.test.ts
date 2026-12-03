// src/server/companies/companies.boundary.test.ts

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

describe("frontière client / serveur des entreprises", () => {
  test("le navigateur n'importe jamais le module serveur ou le mapper", () => {
    const offenders = sources(join(root, "frontend")).filter((file) =>
      /companies\.(server|mapper)|directory(-sources)?\.server|db\/auth-schema|with-user\.server/.test(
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
      "companies.functions.ts",
      "companies.mapper.server.ts",
      "companies.server.ts",
    ]);
  });
});
