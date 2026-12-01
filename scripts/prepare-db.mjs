// scripts/prepare-db.mjs
//
// Lancé par `npm run db:migrate` juste avant les migrations.
//
// - En local (MIGRATION_DATABASE_URL défini, rôles créés par Docker) : ne fait rien.
// - Sur un hébergement à adresse unique (seulement DATABASE_URL, celle du
//   propriétaire de la base, ex. Neon) :
//   1. crée ou met à jour les rôles lc_app et lc_auth, avec un mot de passe
//      dérivé du secret de l'application (même calcul que
//      src/server/db/database.server.ts) : rien à recopier dans l'hébergeur ;
//   2. si la base contient encore l'ancien schéma (table crm_records, sans la
//      table companies), la remet à zéro : les deux schémas sont incompatibles.

import "dotenv/config";
import { createHmac } from "node:crypto";
import postgres from "postgres";

if (process.env.MIGRATION_DATABASE_URL) {
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url || !URL.canParse(url)) {
  console.error("[prepare-db] DATABASE_URL ou MIGRATION_DATABASE_URL est requis.");
  process.exit(1);
}

const secret = process.env.BETTER_AUTH_SECRET || process.env.SESSION_SECRET;
if (!secret) {
  console.error("[prepare-db] BETTER_AUTH_SECRET (ou SESSION_SECRET) est requis.");
  process.exit(1);
}
const rolePassword = (role) =>
  createHmac("sha256", secret).update(`leadcortex-db-role:${role}`).digest("hex");

const { hostname } = new URL(url);
const loopback = ["localhost", "127.0.0.1"].includes(hostname);
const sql = postgres(url, {
  ssl: loopback ? false : "require",
  max: 1,
  prepare: false,
  onnotice: () => undefined,
});

const tableExists = async (name) =>
  (await sql`SELECT to_regclass(${`public.${name}`}) IS NOT NULL AS ok`)[0].ok;

try {
  if ((await tableExists("crm_records")) && !(await tableExists("companies"))) {
    console.warn("[prepare-db] Ancien schéma détecté (crm_records) : remise à zéro de la base.");
    await sql.unsafe("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await sql.unsafe("DROP SCHEMA IF EXISTS public CASCADE");
    await sql.unsafe("CREATE SCHEMA public");
  }

  for (const role of ["lc_auth", "lc_app"]) {
    const [existing] = await sql`SELECT 1 FROM pg_roles WHERE rolname = ${role}`;
    // Noms de rôles constants, mot de passe hexadécimal : pas d'injection possible.
    const verb = existing ? "ALTER" : "CREATE";
    await sql.unsafe(`${verb} ROLE ${role} WITH LOGIN PASSWORD '${rolePassword(role)}'`);
    if (!existing) console.log(`[prepare-db] Rôle ${role} créé.`);
  }
  const [{ db }] = await sql`SELECT current_database() AS db`;
  await sql.unsafe(`GRANT CONNECT ON DATABASE "${db.replaceAll('"', '""')}" TO lc_auth, lc_app`);
  await sql.unsafe("GRANT USAGE ON SCHEMA public TO lc_auth, lc_app");
} finally {
  await sql.end();
}
