// scripts/dev-local.mjs
//
// `npm run dev:local` : le site sur la base Docker de l'ordinateur, sans toucher
// au `.env` (qui peut viser la base en ligne). Les réglages locaux passent par
// l'environnement, qui a priorité sur le `.env`.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";

import { buildEnvFiles } from "./setup-env.mjs";

const stop = (message) => {
  console.error(`\n[dev:local] ${message}`);
  process.exit(1);
};

if (!existsSync(".env.docker.local")) {
  stop("Fichier .env.docker.local absent : la base locale n'a jamais été préparée.");
}

const dockerEnv = readFileSync(".env.docker.local", "utf8");
// Les secrets de l'application que ce calcul inventerait ne sont pas utilisés.
const built = buildEnvFiles({
  env: "",
  dockerEnv,
  random: () => "inutilise",
  hexKey: () => "inutilise",
});
if (Object.keys(parse(built.dockerEnv)).length !== Object.keys(parse(dockerEnv)).length) {
  stop(".env.docker.local est incomplet.");
}
const local = parse(built.env);
const port = Number(process.env.PORT) || 3000;
const env = { ...process.env, APP_URL: `http://localhost:${port}` };
for (const name of [
  "DATABASE_URL",
  "AUTH_DATABASE_URL",
  "MIGRATION_DATABASE_URL",
  "REDIS_URL",
  "SMTP_HOST",
  "SMTP_PORT",
]) {
  env[name] = local[name];
}

const run = (command, failure) => {
  if (spawnSync(command, { env, stdio: "inherit", shell: true }).status !== 0) stop(failure);
};

run(
  "npm run db:up",
  "La base ne démarre pas. Ouvre Docker Desktop, attends qu'il soit prêt, relance.",
);
run("npm run db:migrate", "La mise à jour de la base locale a échoué (message ci-dessus).");
run(
  `npx vite dev --port ${port} --strictPort`,
  "Le site s'est arrêté. Si le port est déjà pris, ferme l'autre « npm run dev ».",
);
