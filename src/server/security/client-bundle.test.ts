// src/server/security/client-bundle.test.ts
// Aucun secret serveur dans les fichiers envoyés au navigateur (dist/client).
// Analyse le dernier `npm run build` ; sans build, le test est sauté (le lancer après un build).
// Deux contrôles : motifs de secret (clés Stripe, URL de base), et valeurs réelles des
// variables serveur présentes (.env ou environnement), jamais affichées : seul le nom l'est.
// Les NOMS de variables ne sont pas cherchés : better-auth en contient sans valeur.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "dotenv";
import { describe, expect, it } from "vitest";

const CLIENT_DIR = join(process.cwd(), "dist", "client");

const SECRET_PATTERNS = [
  /\b[sr]k_(live|test)_[A-Za-z0-9]/,
  /\bwhsec_[A-Za-z0-9]/,
  /\bpostgres(ql)?:\/\//,
  /\brediss?:\/\//,
];

const SERVER_VARS = [
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "AI_API_KEY",
  "BETTER_AUTH_SECRET",
  "DATABASE_URL",
  "AUTH_DATABASE_URL",
  "MIGRATION_DATABASE_URL",
  "REDIS_URL",
  "ADMIN_EMAILS",
  "TOKEN_ENCRYPTION_KEY",
  "API_KEY_ENCRYPTION_KEY",
  "GOOGLE_CLIENT_SECRET",
  "SMTP_PASS",
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(js|mjs|css|html|json|map|txt)$/.test(entry.name) ? [path] : [];
  });
}

function findSecrets(text: string): string[] {
  return SECRET_PATTERNS.filter((pattern) => pattern.test(text)).map(String);
}

function serverValues(): Array<[string, string]> {
  const envFile = join(process.cwd(), ".env");
  const fromFile = existsSync(envFile) ? parse(readFileSync(envFile)) : {};
  return SERVER_VARS.flatMap((name) => {
    const value = (process.env[name] ?? fromFile[name] ?? "").trim();
    // Une valeur trop courte donnerait des faux positifs ; aucun vrai secret n'est si court.
    return value.length >= 12 ? [[name, value] as [string, string]] : [];
  });
}

describe("bundle navigateur", () => {
  it("reconnaît les motifs de secret", () => {
    expect(findSecrets('const k="sk_live_abc123"')).toHaveLength(1);
    expect(findSecrets("postgres://u:p@h/db")).toHaveLength(1);
    expect(findSecrets("rediss://h:6379")).toHaveLength(1);
    expect(findSecrets("const plan = 'starter'")).toEqual([]);
  });

  it.skipIf(!existsSync(CLIENT_DIR))("dist/client ne contient aucun secret serveur", () => {
    const values = serverValues();
    const leaks = files(CLIENT_DIR).flatMap((path) => {
      const text = readFileSync(path, "utf8");
      return [
        ...findSecrets(text),
        ...values.filter(([, value]) => text.includes(value)).map(([name]) => `valeur de ${name}`),
      ].map((what) => `${path} : ${what}`);
    });
    expect(leaks).toEqual([]);
  });
});
