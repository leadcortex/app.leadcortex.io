# LeadCortex (app.leadcortex.io)

Réponds en français, court. Pas de longs guides : seulement les étapes nouvelles.

## Projet
- MVP à vendre d'ici fin janvier 2027. Fonctionnel avant visuel.
- Stack : TanStack Start (React, Vite), Drizzle + Neon (Postgres), Better Auth (Google OAuth). Hébergé sur Render.
- Code : `frontend/` (UI), `src/` (routes), `backend/`. Hors MVP mis de côté : `mis-de-cote/` (voir son README).
- Commandes : `npm run dev`, `npm run test`, `npm run lint`, `npm run build`.

## Règles
- Ne jamais supprimer une fonctionnalité hors MVP : la mettre de côté.
- Design : avant de toucher l'UI, utiliser le skill `design-pro`.

## Économie de tokens
- Lire seulement les lignes utiles (offset/limit), chercher avec Grep avant d'ouvrir un fichier.
- Ne pas ouvrir : `public/` (SVG de 0,5 à 8 Mo), `.recuperation/` (patchs de 12 Mo), `node_modules/`, `dist/`, fichiers `*.lock` / `package-lock.json`.
- Docs détaillées à lire seulement si besoin : `docs/MVP-PLAN.md`, `docs/DEPLOIEMENT-*.md`, `doc/`.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
