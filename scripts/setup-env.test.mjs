// scripts/setup-env.test.mjs

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { buildEnvFiles, setupEnvFiles } from "./setup-env.mjs";

const counter = () => {
  let n = 0;
  return () => `secret${++n}`;
};
const random = counter();
const before = [
  "APP_URL=http://localhost:3000",
  "DATABASE_URL=postgres://x@aws.pooler.supabase.com:6543/db",
  "SUPABASE_DIRECT_URL=postgres://x@y/db",
  "DIRECT_URL=postgres://x@localhost:5433/db",
  "DIRECT_URL=postgres://x@aws.pooler.supabase.com:5432/db",
  "GOOGLE_CLIENT_ID=abc",
].join("\r\n");
const dockerBefore = "POSTGRES_USER=u\nPOSTGRES_PASSWORD=p\nPOSTGRES_DB=d\n";

test("retire Supabase et DIRECT_URL, garde le reste", () => {
  const { env } = buildEnvFiles({ env: before, dockerEnv: dockerBefore, random });
  expect(env).not.toMatch(/supabase|DIRECT_URL=postgres:\/\/x/i);
  expect(env).not.toMatch(/^DIRECT_URL=/m);
  expect(env).toContain("GOOGLE_CLIENT_ID=abc");
  expect(env.match(/^DATABASE_URL=/gm)).toHaveLength(1);
  expect(env).toMatch(/^DATABASE_URL=postgres:\/\/lc_app:.+@localhost:5433\/d$/m);
  expect(env).toMatch(/^AUTH_DATABASE_URL=postgres:\/\/lc_auth:/m);
  expect(env).toMatch(/^MIGRATION_DATABASE_URL=postgres:\/\/lc_owner:/m);
});

test("relancé, ne change aucun mot de passe", () => {
  const first = buildEnvFiles({ env: before, dockerEnv: dockerBefore, random });
  const second = buildEnvFiles({ ...first, random });
  expect(second).toEqual(first);
});

test("complète les deux fichiers et garde les identifiants Postgres existants", () => {
  const { env, dockerEnv } = buildEnvFiles({
    env: before,
    dockerEnv: dockerBefore,
    random: counter(),
  });
  expect(dockerEnv).toBe(
    [
      "POSTGRES_USER=u",
      "POSTGRES_PASSWORD=p",
      "POSTGRES_DB=d",
      "LC_OWNER_PASSWORD=secret1",
      "LC_AUTH_PASSWORD=secret2",
      "LC_APP_PASSWORD=secret3",
      "REDIS_PASSWORD=secret4",
      "",
    ].join("\n"),
  );
  expect(env).toBe(
    [
      "APP_URL=http://localhost:3000",
      "DATABASE_URL=postgres://lc_app:secret3@localhost:5433/d",
      "GOOGLE_CLIENT_ID=abc",
      "AUTH_DATABASE_URL=postgres://lc_auth:secret2@localhost:5433/d",
      "MIGRATION_DATABASE_URL=postgres://lc_owner:secret1@localhost:5433/d",
      "REDIS_URL=redis://:secret4@127.0.0.1:6379",
      "SMTP_HOST=127.0.0.1",
      "SMTP_PORT=1025",
      "",
    ].join("\r\n"),
  );
});

test("retire les commentaires qui parlent de Supabase ou de DIRECT_URL", () => {
  const { env } = buildEnvFiles({
    env: "# Notes\n# URL Supabase\n# DIRECT_URL=x\n# Pas de pooler ici\nAPP_URL=a\n",
    dockerEnv: dockerBefore,
    random: counter(),
  });
  expect(env.startsWith("# Notes\nAPP_URL=a\n")).toBe(true);
  expect(env).not.toMatch(/supabase|pooler|# DIRECT_URL/i);
});

describe("setupEnvFiles", () => {
  let directory;
  const file = (name) => join(directory, name);
  const read = (name) => readFileSync(file(name), "utf8");

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "lc-env-"));
    writeFileSync(file(".env"), before);
    writeFileSync(file(".env.docker.local"), dockerBefore);
  });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  test("sauvegarde l'ancien .env sans écraser une sauvegarde existante", () => {
    setupEnvFiles(directory, { random: counter(), log: () => {} });
    expect(read(".env.sauvegarde.local")).toBe(before);
    const written = read(".env");
    setupEnvFiles(directory, { random: counter(), log: () => {} });
    expect(read(".env.sauvegarde.local")).toBe(before);
    expect(read(".env")).toBe(written);
  });

  test("ne laisse aucun fichier temporaire", () => {
    setupEnvFiles(directory, { random: counter(), log: () => {} });
    expect(readdirSync(directory).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  test("n'écrit aucun des deux fichiers si l'un échoue", () => {
    mkdirSync(file(".env.tmp"));
    expect(() => setupEnvFiles(directory, { random: counter(), log: () => {} })).toThrow();
    expect(read(".env")).toBe(before);
    expect(read(".env.docker.local")).toBe(dockerBefore);
    expect(readdirSync(directory)).not.toContain(".env.docker.local.tmp");
  });

  test("n'affiche que des noms de variables", () => {
    const lines = [];
    setupEnvFiles(directory, { random: counter(), log: (line) => lines.push(line) });
    const output = lines.join("\n");
    expect(output).toContain("SUPABASE_DIRECT_URL");
    expect(output).toContain("DIRECT_URL");
    expect(output).toContain("LC_APP_PASSWORD");
    expect(output).not.toMatch(/secret\d|postgres:|redis:|localhost|abc|127\.0\.0\.1/);
  });
});
