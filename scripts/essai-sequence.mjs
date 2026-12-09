// scripts/essai-sequence.mjs
//
// Génère une séquence pour un expéditeur et un prospect fictifs, pour juger la qualité.
// Utilise la vraie fonction (prompt, vérification, repli) avec la clé serveur :
//
//   PowerShell : $env:AI_API_KEY="..."; $env:AI_PROVIDER="Google Gemini"; npx tsx scripts/essai-sequence.mjs
//   Bash       : AI_API_KEY=... AI_PROVIDER="Google Gemini" npx tsx scripts/essai-sequence.mjs
//
// Sans AI_API_KEY : affiche la trame locale. Le script ne lit aucun fichier .env
// et n'affiche jamais la clé. Option --prompt pour voir ce qui est envoyé au modèle.

import {
  buildSequencePrompt,
  generateSequenceWithAi,
  reviewSequence,
} from "../src/server/sequences/sequence-ai.server.ts";

const input = {
  prompt: "Proposer un audit gratuit de la maintenance des lignes de production",
  audience: "Directeurs de production de PME industrielles",
  stepCount: 5,
};

const sender = {
  company: "Capteo",
  role: "Fondateur",
  sector: "Maintenance industrielle",
  offer:
    "Des capteurs posés sur les machines existantes qui signalent une panne une à deux semaines avant l'arrêt",
  target: "PME industrielles de 50 à 500 salariés, directeurs de production ou de maintenance",
  tone: "direct et sobre",
  objections: "Déjà une GMAO ; pas le temps d'un projet",
  hasSignature: true,
};

const prospect = {
  title: "Directrice de production",
  company: "Plastiques du Rhône",
  industry: "Plasturgie",
  location: "Lyon",
  companySize: "51-200",
  signal: "Recrute deux techniciens de maintenance (offres publiées en novembre)",
};

if (process.argv.includes("--prompt")) {
  const { system, prompt } = buildSequencePrompt(input, sender, prospect);
  console.log(
    `--- SYSTÈME (${system.length} caractères) ---\n${system}\n\n--- MESSAGE ---\n${prompt}\n`,
  );
}

console.log(
  process.env.AI_API_KEY
    ? `Clé serveur : oui (${process.env.AI_PROVIDER || "Google Gemini"})`
    : "Clé serveur : non, trame locale",
);

const started = Date.now();
const result = await generateSequenceWithAi(input, { keys: [], sender, prospect });
const { sequence } = result;

console.log(
  `Source : ${result.source}${result.message ? ` (${result.message})` : ""} en ${Date.now() - started} ms\n`,
);
console.log(`# ${sequence.name}\n${sequence.objective} | ${sequence.audience}\n`);
for (const [i, step] of sequence.steps.entries()) {
  const words = step.content.split(/\s+/).filter(Boolean).length;
  console.log(
    `## ${i + 1}. J+${step.delay} ${step.type}${step.subject ? ` : « ${step.subject} »` : ""} (${words} mots)`,
  );
  console.log(`${step.content}\n`);
}
const { problems } = reviewSequence(sequence);
console.log(
  problems.length ? `Problèmes restants :\n- ${problems.join("\n- ")}` : "Vérification : conforme.",
);
