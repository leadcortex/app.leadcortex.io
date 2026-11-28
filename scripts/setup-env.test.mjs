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
const hexCounter = () => {
  let n = 0;
  return () => String(++n).repeat(64);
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
    hexKey: hexCounter(),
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
      "BETTER_AUTH_SECRET=secret5",
      "SMTP_FROM=LeadCortex <no-reply@leadcortex.localhost>",
      `TOKEN_ENCRYPTION_KEY=${"1".repeat(64)}`,
      `API_KEY_ENCRYPTION_KEY=${"2".repeat(64)}`,
      "",
    ].join("\r\n"),
  );
});

test("crée les clés de chiffrement en 64 caractères hexadécimaux par défaut", () => {
  const { env } = buildEnvFiles({ env: "APP_URL=a\n", dockerEnv: dockerBefore, random: counter() });
  const token = /^TOKEN_ENCRYPTION_KEY=(.*)$/m.exec(env)?.[1];
  const apiKey = /^API_KEY_ENCRYPTION_KEY=(.*)$/m.exec(env)?.[1];
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  expect(apiKey).toMatch(/^[0-9a-f]{64}$/);
  expect(apiKey).not.toBe(token);
});

test("ne change jamais une clé de chiffrement déjà remplie, remplit une clé vide", () => {
  const filled = "TOKEN_ENCRYPTION_KEY=existante\nAPI_KEY_ENCRYPTION_KEY=\n";
  const { env } = buildEnvFiles({
    env: filled,
    dockerEnv: dockerBefore,
    random: counter(),
    hexKey: hexCounter(),
  });
  expect(
    env.startsWith(`TOKEN_ENCRYPTION_KEY=existante\nAPI_KEY_ENCRYPTION_KEY=${"1".repeat(64)}\n`),
  ).toBe(true);
  expect(env.match(/^(TOKEN_ENCRYPTION_KEY|API_KEY_ENCRYPTION_KEY)=/gm)).toHaveLength(2);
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

test("ne change jamais un APP_URL déjà rempli", () => {
  const { env } = buildEnvFiles({
    env: "APP_URL=https://exemple.test\n",
    dockerEnv: dockerBefore,
    random: counter(),
  });
  expect(env.startsWith("APP_URL=https://exemple.test\n")).toBe(true);
  expect(env.match(/^APP_URL=/gm)).toHaveLength(1);
});

test("remplit un APP_URL ou un BETTER_AUTH_SECRET vide", () => {
  const { env } = buildEnvFiles({
    env: 'APP_URL=\nBETTER_AUTH_SECRET=""\n',
    dockerEnv: dockerBefore,
    random: counter(),
  });
  expect(env).toMatch(/^APP_URL=http:\/\/localhost:3000$/m);
  expect(env).toMatch(/^BETTER_AUTH_SECRET=secret\d$/m);
  expect(env.match(/^(APP_URL|BETTER_AUTH_SECRET)=/gm)).toHaveLength(2);
});

test("ne crée plus SESSION_SECRET et ne retire pas celui qui existe", () => {
  const build = (env) => buildEnvFiles({ env, dockerEnv: dockerBefore, random: counter() }).env;
  expect(build("APP_URL=a\n")).not.toContain("SESSION_SECRET");
  expect(build("SESSION_SECRET=ancien\n")).toContain("SESSION_SECRET=ancien\n");
});

test("crée BETTER_AUTH_SECRET et SMTP_FROM s'ils manquent", () => {
  const { env } = buildEnvFiles({
    env: "APP_URL=a\n",
    dockerEnv: dockerBefore,
    random: counter(),
  });
  expect(env).toMatch(/^BETTER_AUTH_SECRET=secret\d$/m);
  expect(env).toMatch(/^SMTP_FROM=LeadCortex <no-reply@leadcortex\.localhost>$/m);
});

test("ne change jamais un BETTER_AUTH_SECRET ou un SMTP_FROM déjà remplis", () => {
  const filled = "BETTER_AUTH_SECRET=existant\nSMTP_FROM=Autre <a@exemple.test>\n";
  const { env } = buildEnvFiles({ env: filled, dockerEnv: dockerBefore, random: counter() });
  expect(env.startsWith(filled)).toBe(true);
  expect(env.match(/^(BETTER_AUTH_SECRET|SMTP_FROM)=/gm)).toHaveLength(2);
});

describe("première installation sans .env", () => {
  let directory;
  const read = (name) => readFileSync(join(directory, name), "utf8");
  const valueIn = (text, name) => new RegExp(`^${name}=(.*?)\\r?$`, "m").exec(text)?.[1];
  const names = (text) => [...text.matchAll(/^([A-Z0-9_]+)=/gm)].map((match) => match[1]);
  const example = [
    "# Exemple",
    "APP_URL=http://localhost:3000",
    "DATABASE_URL=",
    "AUTH_DATABASE_URL=",
    "MIGRATION_DATABASE_URL=",
    "REDIS_URL=",
    "SMTP_HOST=",
    "SMTP_PORT=",
    "BETTER_AUTH_SECRET=",
    "SMTP_FROM=",
    "TOKEN_ENCRYPTION_KEY=",
    "API_KEY_ENCRYPTION_KEY=",
    "GOOGLE_CLIENT_ID=",
    "",
  ].join("\r\n");

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "lc-env-"));
  });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  test("dossier vide : APP_URL et BETTER_AUTH_SECRET présents, inchangés à la relance", () => {
    setupEnvFiles(directory, { log: () => {} });
    const first = read(".env");
    const firstDocker = read(".env.docker.local");
    expect(valueIn(first, "APP_URL")).toBe("http://localhost:3000");
    expect(Buffer.byteLength(valueIn(first, "BETTER_AUTH_SECRET") ?? "")).toBeGreaterThanOrEqual(
      32,
    );
    setupEnvFiles(directory, { log: () => {} });
    expect(read(".env")).toBe(first);
    expect(read(".env.docker.local")).toBe(firstDocker);
  });

  test("part de .env.example, sans doublon, et n'affiche que des noms", () => {
    writeFileSync(join(directory, ".env.example"), example);
    const lines = [];
    setupEnvFiles(directory, { random: counter(), log: (line) => lines.push(line) });
    const env = read(".env");
    expect(env.startsWith("# Exemple\r\n")).toBe(true);
    expect(names(env)).toEqual(names(example));
    expect(valueIn(env, "BETTER_AUTH_SECRET")).toBe("secret6");
    expect(valueIn(env, "DATABASE_URL")).toMatch(/^postgres:\/\/lc_app:/);
    expect(read(".env.example")).toBe(example);
    expect(lines[0]).toContain("GOOGLE_CLIENT_ID");
    expect(lines[0]).toContain("BETTER_AUTH_SECRET");
    expect(lines.join("\n")).not.toMatch(/secret\d|postgres:|redis:|localhost|127\.0\.0\.1/);
  });

  test("ignore .env.example quand .env existe", () => {
    writeFileSync(join(directory, ".env.example"), example);
    writeFileSync(join(directory, ".env"), "APP_URL=a\n");
    setupEnvFiles(directory, { random: counter(), log: () => {} });
    expect(read(".env")).not.toContain("GOOGLE_CLIENT_ID");
  });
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
