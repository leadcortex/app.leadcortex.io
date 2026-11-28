// scripts/setup-env.mjs

import { randomBytes } from "node:crypto";
import {
  constants,
  copyFileSync,
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;
const REMOVED_NAME = /^(DIRECT_URL$|SUPABASE_)/;
const REMOVED_COMMENT = /^\s*#.*(supabase|pooler|DIRECT_URL)/i;

const randomSecret = () => randomBytes(32).toString("base64url");
const randomHexKey = () => randomBytes(32).toString("hex");

function parse(text) {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return { lines, eol: text.includes("\r\n") ? "\r\n" : "\n" };
}

const format = (lines, eol) => lines.join(eol) + eol;

const nameOf = (line) => ASSIGNMENT.exec(line)?.[1];

const namesOf = (text) => new Set(parse(text).lines.map(nameOf).filter(Boolean));

function valueOf(lines, name) {
  const line = lines.findLast((candidate) => nameOf(candidate) === name);
  if (line === undefined) return "";
  const value = ASSIGNMENT.exec(line)[2].trim();
  return /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value;
}

function upsert(lines, name, value) {
  const index = lines.findIndex((line) => nameOf(line) === name);
  if (index === -1) return [...lines, `${name}=${value}`];
  return lines
    .map((line, i) => (i === index ? `${name}=${value}` : line))
    .filter((line, i) => i === index || nameOf(line) !== name);
}

export function buildEnvFiles({ env, dockerEnv, random, hexKey = randomHexKey }) {
  const docker = parse(dockerEnv);
  let dockerLines = docker.lines;
  const keep = (name, create) => {
    const current = valueOf(dockerLines, name);
    if (current) return current;
    const value = create();
    dockerLines = upsert(dockerLines, name, value);
    return value;
  };

  keep("POSTGRES_USER", () => "leadcortex");
  keep("POSTGRES_PASSWORD", random);
  const database = keep("POSTGRES_DB", () => "leadcortex");
  const owner = keep("LC_OWNER_PASSWORD", random);
  const auth = keep("LC_AUTH_PASSWORD", random);
  const app = keep("LC_APP_PASSWORD", random);
  const redis = keep("REDIS_PASSWORD", random);

  const url = (role, password) =>
    `postgres://${role}:${encodeURIComponent(password)}@localhost:5433/${encodeURIComponent(database)}`;

  const source = parse(env);
  const kept = source.lines.filter(
    (line) => !REMOVED_NAME.test(nameOf(line) ?? "") && !REMOVED_COMMENT.test(line),
  );
  const connected = Object.entries({
    DATABASE_URL: url("lc_app", app),
    AUTH_DATABASE_URL: url("lc_auth", auth),
    MIGRATION_DATABASE_URL: url("lc_owner", owner),
    REDIS_URL: `redis://:${encodeURIComponent(redis)}@127.0.0.1:6379`,
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "1025",
  }).reduce((lines, [name, value]) => upsert(lines, name, value), kept);
  const envLines = Object.entries({
    APP_URL: () => "http://localhost:3000",
    BETTER_AUTH_SECRET: random,
    SMTP_FROM: () => "LeadCortex <no-reply@leadcortex.localhost>",
    TOKEN_ENCRYPTION_KEY: hexKey,
    API_KEY_ENCRYPTION_KEY: hexKey,
  }).reduce(
    (lines, [name, create]) => (valueOf(lines, name) ? lines : upsert(lines, name, create())),
    connected,
  );

  return { env: format(envLines, source.eol), dockerEnv: format(dockerLines, docker.eol) };
}

function writeAllOrNothing(files) {
  const written = [];
  try {
    for (const [path, content] of files) {
      writeFileSync(`${path}.tmp`, content, { mode: 0o600 });
      written.push(path);
    }
  } catch (error) {
    for (const path of written) rmSync(`${path}.tmp`, { force: true });
    throw error;
  }
  for (const [path] of files) renameSync(`${path}.tmp`, path);
}

export function setupEnvFiles(
  directory,
  { random = randomSecret, hexKey = randomHexKey, log = console.log } = {},
) {
  const envPath = join(directory, ".env");
  const dockerPath = join(directory, ".env.docker.local");
  const backupPath = join(directory, ".env.sauvegarde.local");
  const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");

  const before = { env: read(envPath), dockerEnv: read(dockerPath) };
  const seed = existsSync(envPath) ? before.env : read(join(directory, ".env.example"));
  const after = buildEnvFiles({ env: seed, dockerEnv: before.dockerEnv, random, hexKey });

  if (existsSync(envPath) && !existsSync(backupPath)) {
    copyFileSync(envPath, backupPath, constants.COPYFILE_EXCL);
  }
  writeAllOrNothing([
    [dockerPath, after.dockerEnv],
    [envPath, after.env],
  ]);

  for (const [key, file] of [
    ["env", ".env"],
    ["dockerEnv", ".env.docker.local"],
  ]) {
    const previous = namesOf(before[key]);
    const next = namesOf(after[key]);
    const added = [...next].filter((name) => !previous.has(name));
    const removed = [...previous].filter((name) => !next.has(name));
    log(`${file} ajoutées : ${added.join(", ") || "aucune"}`);
    log(`${file} retirées : ${removed.join(", ") || "aucune"}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  setupEnvFiles(join(dirname(fileURLToPath(import.meta.url)), ".."));
}
