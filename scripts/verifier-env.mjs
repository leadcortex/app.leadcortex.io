// scripts/verifier-env.mjs
//
// `node scripts/verifier-env.mjs` : dit quelles variables du .env manquent, à quoi elles
// servent et où les obtenir. N'affiche JAMAIS une valeur (seulement présente / absente).

import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";

const VARS = [
  // [nom, obligatoire ?, à quoi ça sert, où l'obtenir]
  ["APP_URL", true, "adresse du site", "http://localhost:3000 en local, https://sonavit.com en ligne"],
  ["DATABASE_URL", true, "base de données (accès appli)", "Neon → projet → Connection string (rôle lc_app)"],
  ["AUTH_DATABASE_URL", true, "base de données (connexion)", "Neon, rôle lc_auth (voir scripts/setup-neon.mjs)"],
  ["MIGRATION_DATABASE_URL", true, "création des tables", "Neon, rôle propriétaire"],
  ["BETTER_AUTH_SECRET", true, "sécurise les sessions", "généré par : node scripts/setup-env.mjs"],
  ["TOKEN_ENCRYPTION_KEY", true, "chiffre les jetons Gmail", "généré par : node scripts/setup-env.mjs"],
  ["API_KEY_ENCRYPTION_KEY", true, "chiffre les clés IA des clients", "généré par : node scripts/setup-env.mjs"],
  ["GOOGLE_CLIENT_ID", true, "connexion avec Google", "console.cloud.google.com → API et services → Identifiants"],
  ["GOOGLE_CLIENT_SECRET", true, "connexion avec Google", "même endroit que GOOGLE_CLIENT_ID"],
  ["GOOGLE_GMAIL_REDIRECT_URI", true, "connexion de la boîte Gmail", "APP_URL + /auth/gmail/callback (ex. http://localhost:3000/auth/gmail/callback)"],
  ["AI_API_KEY", true, "IA qui écrit les séquences", "clé gratuite : aistudio.google.com → Get API key"],
  ["AI_PROVIDER", true, "fournisseur de l'IA", "écrire : Google Gemini"],
  ["SMTP_HOST", true, "envoi des e-mails du site", "Brevo → SMTP & API (smtp-relay.brevo.com)"],
  ["SMTP_PORT", true, "envoi des e-mails du site", "587"],
  ["SMTP_USER", true, "envoi des e-mails du site", "Brevo → SMTP & API → identifiant"],
  ["SMTP_PASS", true, "envoi des e-mails du site", "Brevo → SMTP & API → clé SMTP"],
  ["SMTP_FROM", true, "expéditeur des e-mails", "Sonavit <no-reply@sonavit.com>"],
  ["REDIS_URL", false, "limite anti-abus partagée", "Upstash (gratuit) ; facultatif en local"],
  ["STRIPE_SECRET_KEY", false, "paiement", "plus tard : après le SIREN (dashboard.stripe.com)"],
  ["STRIPE_WEBHOOK_SECRET", false, "paiement", "plus tard : après le SIREN"],
  ["ADMIN_EMAILS", false, "accès administrateur", "ton adresse e-mail Sonavit"],
];

if (!existsSync(".env")) {
  console.log("Aucun fichier .env : lance d'abord  node scripts/setup-env.mjs");
  process.exit(1);
}

const env = parse(readFileSync(".env", "utf8"));
let missing = 0;
for (const [name, required, what, where] of VARS) {
  const ok = Boolean(env[name]?.trim());
  if (!ok && required) missing++;
  const mark = ok ? "OK      " : required ? "MANQUE  " : "plus tard";
  console.log(`${mark} ${name.padEnd(26)} ${what}${ok ? "" : `\n          → ${where}`}`);
}
const fromName = /leadcortex/i.test(env.SMTP_FROM ?? "");
if (fromName) console.log("\nÀ CORRIGER  SMTP_FROM contient encore « LeadCortex » : remplace par Sonavit.");
console.log(`\n${missing === 0 ? "Tout l'obligatoire est rempli." : `${missing} variable(s) obligatoire(s) à remplir.`}`);
