// scripts/setup-neon.mjs
//
// Prépare une base Postgres hébergée (Neon) pour LeadCortex : crée ou met à
// jour les rôles lc_owner, lc_auth et lc_app avec des mots de passe neufs, leur
// donne les mêmes droits qu'en local (infra/postgres/init/01-roles.sh), puis
// affiche les trois adresses à copier dans l'hébergeur.
//
// Usage (depuis le dossier du projet) :
//   NEON_OWNER_URL="postgresql://neondb_owner:...@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require" \
//     node scripts/setup-neon.mjs [--reset]
//
// --reset efface TOUT le contenu de la base (schémas public et drizzle) avant
// de recréer les rôles. À n'utiliser que sur une base de test.
//
// Relancer le script change les mots de passe : il faut alors recopier les
// trois adresses dans l'hébergeur.

import { randomBytes } from "node:crypto";
import postgres from "postgres";

const ROLES = ["lc_owner", "lc_auth", "lc_app"];

const ownerUrl = process.env.NEON_OWNER_URL;
if (!ownerUrl || !URL.canParse(ownerUrl)) {
  console.error("Définis NEON_OWNER_URL avec l'adresse de connexion du propriétaire de la base.");
  process.exit(1);
}
const reset = process.argv.includes("--reset");

const parsed = new URL(ownerUrl);
if (parsed.hostname.includes("-pooler")) {
  console.error(
    "Utilise l'adresse directe (sans « -pooler »), désactive « Pooling de connexions » dans Neon.",
  );
  process.exit(1);
}
const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
const loopback = ["localhost", "127.0.0.1"].includes(parsed.hostname);
const sql = postgres(ownerUrl, {
  ssl: loopback ? false : "require",
  max: 1,
  onnotice: () => undefined,
});

const passwords = Object.fromEntries(ROLES.map((role) => [role, randomBytes(24).toString("hex")]));

try {
  if (reset) {
    await sql.unsafe("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await sql.unsafe("DROP SCHEMA IF EXISTS public CASCADE");
    await sql.unsafe("CREATE SCHEMA public");
    console.log("Base remise à zéro.");
  }

  for (const role of ROLES) {
    const [existing] = await sql`SELECT 1 FROM pg_roles WHERE rolname = ${role}`;
    const password = passwords[role];
    // Les noms de rôles sont des constantes ; le mot de passe est hexadécimal.
    if (existing) {
      await sql.unsafe(`ALTER ROLE ${role} WITH LOGIN PASSWORD '${password}'`);
    } else {
      await sql.unsafe(`CREATE ROLE ${role} WITH LOGIN PASSWORD '${password}'`);
    }
  }

  const db = `"${database.replaceAll('"', '""')}"`;
  await sql.unsafe(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC`);
  await sql.unsafe("REVOKE ALL ON SCHEMA public FROM PUBLIC");
  await sql.unsafe(`GRANT CONNECT ON DATABASE ${db} TO lc_owner, lc_auth, lc_app`);
  await sql.unsafe("GRANT USAGE ON SCHEMA public TO lc_owner, lc_auth, lc_app");
  await sql.unsafe(`GRANT CREATE ON DATABASE ${db} TO lc_owner`);
  await sql.unsafe("GRANT CREATE ON SCHEMA public TO lc_owner");
} finally {
  await sql.end();
}

const urlFor = (role) => {
  const url = new URL(ownerUrl);
  url.username = role;
  url.password = passwords[role];
  url.search = loopback ? "" : "?sslmode=require";
  return url.toString();
};

console.log("\nRôles prêts. Copie ces trois lignes dans les variables de l'hébergeur :\n");
console.log(`DATABASE_URL=${urlFor("lc_app")}`);
console.log(`AUTH_DATABASE_URL=${urlFor("lc_auth")}`);
console.log(`MIGRATION_DATABASE_URL=${urlFor("lc_owner")}`);
console.log("\nNe les partage avec personne et ne les mets pas dans Git.");
