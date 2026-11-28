# Task 5 — API Prospects côté serveur : rapport

Statut : terminé. Commit `feat(backend): API Prospects`.

## Livré
- `src/shared/domain/lead.ts` : `LEAD_STATUSES`, `LEAD_STAGES`, `Lead`, `leadInputSchema`, `leadPatchSchema`, `leadIdSchema`, `updateLeadSchema`, `listLeadsSchema` (limite 1..100, défaut 50 ; offset ≤ 100 000), `LeadPage`. Objets stricts, longueurs bornées, liens http(s) seulement (refus `javascript:`/`data:`), 50 étiquettes max.
- `src/server/db/auth-schema.ts` + `drizzle/0007_prospects_lead_fields.sql` (généré, aucun DROP, appliqué par `npm run db:migrate`) : `email` nullable, `status` défaut `queued`, colonnes du `Lead`, index `(user_id, created_at)`. Droits et RLS de `prospects` déjà en place (0003, droits au niveau table) : pas de migration de droits nécessaire.
- `src/server/prospects/prospects.mapper.server.ts` : `rowToLead`, `inputToInsert`, `patchToUpdate`.
- `src/server/prospects/prospects.server.ts` : `*ForRequest` (session, origine pour les écritures, `withUser` + filtre `user_id` explicite, erreurs génériques sans données personnelles dans les journaux).
- `src/server/prospects/prospects.functions.ts` : `listLeads`, `getLead`, `createLead`, `updateLead`, `deleteLead` (remplacent `listProspects`/`createProspect`, inutilisés côté navigateur).

## Décisions
- `id` refusé à la création (contrainte globale « jamais d'id venu du client »), contrairement à l'ancien plan (Review Focus 1, annuler/rétablir avec le même id) : à traiter côté hook (recréation = nouvel id).
- Prospect d'un autre ou inexistant : même erreur `Prospect introuvable.` pour get/update/delete.
- `listLeads` renvoie `{ leads, nextOffset }` (limite+1 pour détecter la suite) au lieu de `Lead[]` limité à 1000.
- `linkedin` et `website` ajoutés au type partagé (le travail non commité de `mock-data.ts` les ajoute au `Lead`).
- `mock-data.ts` non modifié (travail non commité de l'utilisateur) : la réexportation du type depuis `@shared/domain/lead` reste à faire.
- Mapper suffixé `.server.ts` (protection d'import de TanStack Start) ; imports relatifs (la config `test:db` n'a pas les alias).
- Statut ou étape inconnus en base (ex. ancien défaut `raw`) lus comme `queued` / absent ; aucune ligne existante réécrite.

## Revue de sécurité
- Lecture/modification/suppression croisées : testées (`prospects.itest.ts`), refusées comme prospect absent ; RLS forcée en défense en profondeur.
- `userId`/`id` dans un patch, `userId`/`id` à la création, champ inconnu : refusés par le schéma (tests unitaires et itest).
- Pagination : `limit > 100`, `0`, offset négatif, clé inconnue refusés.
- Origine étrangère et absence de session : refusées, rien n'est écrit (itest).
- Fuite vers le client : `prospects.boundary.test.ts` vérifie qu'aucun fichier de `frontend/` n'importe le module serveur, le mapper, le schéma ou `withUser`, et que les modules internes sont `.server.ts` ; `lead.ts` n'importe rien du serveur (test).

## Tests
- Unitaires : 20 nouveaux, verts. `npm test` : 8 échecs, identiques à la référence.
- `npm run test:db` : 65/65 (7 nouveaux).
- `tsc` : 26 erreurs (référence), aucune dans les fichiers touchés. ESLint propre sur les fichiers touchés.

## Risques restants
- Aucun quota/limite de débit sur la création de prospects (un utilisateur peut remplir la table) : à prévoir avec le hook.
- Pagination par offset : coût croissant sur de grands volumes ; passer à un curseur `(created_at, id)` si besoin.
- Les liens (`avatarUrl`, logos) restent des URL externes : à l'affichage, garder les mêmes précautions que `avatar-url.server.ts`.
