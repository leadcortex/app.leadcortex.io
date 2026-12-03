# LeadCortex : carte du projet (à lire en premier, ne pas relire tout le dépôt)

Répondre en français, court. Fonctionnalités avant visuel. Ne pas changer le visuel des pages gardées.

## Où est quoi
- `frontend/routes/app/` : pages (people, companies, sequences, emails, carte, settings).
- `frontend/components/<page>/` : composants de chaque page. `frontend/lib/` : logique et état (`state/store.tsx`).
- `src/server/<sujet>/` : serveur (auth, prospects, companies, sequences, assistant, map, directory). `src/shared/domain/` : types et règles partagés.
- `drizzle/` : migrations. `scripts/` : démarrage et base.

## À ne pas ouvrir sauf demande précise
`academy/`, `mis-de-cote/` (modules en pause), `doc/`, `docs/`, `dist/`, `node_modules/`, `public/`, `*.lock`, `package-lock.json`, `src/routeTree.gen.ts`.

## Règles de travail (économie de tokens)
- Chercher avec Grep/Glob sur un mot précis, lire seulement les lignes utiles (offset/limit), jamais un dossier entier.
- Une tâche = une conversation. Nouvelle tâche : nouvelle conversation (ou `/clear`). Conversation longue : `/compact`.
- Lancer seulement les tests concernés (`npx vitest run <fichier>`), pas toute la suite à chaque fois.
- Modèle léger (Sonnet) pour les petites retouches, modèle fort seulement pour les gros chantiers.

## Repères
- Angles droits (3px) sur les éléments dans toute l'app : `html[data-ui-shape="droit"]` (AppShell) et fin de `frontend/styles.css`. `data-ui-keep-round` pour garder un arrondi.
- Modules en pause : `frontend/lib/core/feature-flags.ts` + `mis-de-cote/README.md`.
- Plan MVP : `docs/MVP-PLAN.md`. Design : skill `design-pro`.
