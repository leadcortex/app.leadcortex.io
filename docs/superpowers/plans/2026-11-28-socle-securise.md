# Socle sécurisé (partie 1 sur 3) : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une base PostgreSQL locale sous Docker, à droits limités et cloisonnée par utilisateur, utilisée par le code existant, sans plus aucune cible Supabase.

**Architecture:** Trois services Compose (postgres, redis, mailpit) liés à `127.0.0.1`. Un script d'initialisation crée trois rôles ; une migration pose les droits et la « row level security ». Le serveur parle à la base par deux connexions (`lc_app`, `lc_auth`) et un helper `withUser`.

**Tech Stack:** Docker Compose 5, `postgres:16-alpine`, `redis:7-alpine`, `axllent/mailpit:v1.30`, Drizzle 0.45 / drizzle-kit 0.31, `postgres` 3, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-11-28-socle-et-connexion-design.md` (partie 1 « Socle »). Les parties 2 « La porte » et 3 « L'arrivée » auront chacune leur plan, après accord.

## Global Constraints

- Variables : `DATABASE_URL` (rôle `lc_app`), `AUTH_DATABASE_URL` (`lc_auth`), `MIGRATION_DATABASE_URL` (`lc_owner`). `DIRECT_URL` et `SUPABASE_*` disparaissent.
- Le super-utilisateur Postgres n'apparaît dans aucune URL de l'application.
- Tout port publié est lié à `127.0.0.1`.
- Aucun secret dans Git, dans une commande affichée ou dans la conversation. Ne jamais afficher le contenu de `.env` ou `.env.docker.local`.
- Détruire le volume `appleadcortexio_pgdata` : seulement après sauvegarde et confirmation explicite de l'utilisateur.
- Fichiers `.sh` en fins de ligne LF.
- Convention : en-tête `// chemin/du/fichier`, aucun commentaire explicatif.
- L'arbre de travail contient des modifications sans rapport (dont `package.json`). Ne jamais faire `git add -A` ; pour `package.json`, n'indexer que les lignes de la tâche, sinon demander. Pas de `git push`.
- Référence avant travaux : `npx tsc --noEmit -p .` donne 26 erreurs ; `npm test` donne 8 échecs, 109 réussites. Ne pas en ajouter, ne pas les corriger.

## Review Focus

1. Connexion réutilisée après `withUser` : une requête sans utilisateur doit voir 0 ligne, sans erreur de conversion sur la chaîne vide (Task 3).
2. `withUser` avec un identifiant vide ou non UUID : rejet avant toute requête (Task 3).
3. Relancer le script d'environnement : les mots de passe déjà créés sont conservés, sinon l'application ne peut plus ouvrir la base (Task 1).
4. Table ajoutée plus tard avec `user_id` mais sans cloisonnement : un test doit échouer (Task 3).
5. Script d'initialisation enregistré en CRLF sous Windows : le conteneur ne démarre pas ; `.gitattributes` l'empêche (Task 2).

---

### Task 1: Fichiers d'environnement sûrs

**Files:**
- Create: `scripts/setup-env.mjs`
- Test: `scripts/setup-env.test.mjs`
- Create: `.env.docker.example`
- Modify: `.env.example`, `drizzle.config.ts`, `.gitignore`, `package.json` (script `"env:setup": "node scripts/setup-env.mjs"`)

**Interfaces:**
- Produces: `buildEnvFiles({ env: string, dockerEnv: string, random: () => string }): { env: string, dockerEnv: string }`
  - `dockerEnv` contient `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `LC_OWNER_PASSWORD`, `LC_AUTH_PASSWORD`, `LC_APP_PASSWORD`, `REDIS_PASSWORD`
  - `env` contient `DATABASE_URL`, `AUTH_DATABASE_URL`, `MIGRATION_DATABASE_URL` (hôte `localhost:5433`), `REDIS_URL` (`redis://:<mdp>@127.0.0.1:6379`), `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`

- [ ] **Step 1: Test qui échoue**

```js
const random = (() => { let n = 0; return () => `secret${++n}`; })();
const before = [
  "APP_URL=http://localhost:3000",
  "DATABASE_URL=postgres://x@aws.pooler.supabase.com:6543/db",
  "SUPABASE_DIRECT_URL=postgres://x@y/db",
  "DIRECT_URL=postgres://x@localhost:5433/db",
  "DIRECT_URL=postgres://x@aws.pooler.supabase.com:5432/db",
  "GOOGLE_CLIENT_ID=abc",
].join("\r\n");
const dockerBefore = "POSTGRES_USER=u\nPOSTGRES_PASSWORD=p\nPOSTGRES_DB=d\n";

test("retire Supabase et DIRECT_URL, garde le reste", () => {
  const { env } = buildEnvFiles({ env: before, dockerEnv: dockerBefore, random });
  expect(env).not.toMatch(/supabase|DIRECT_URL=postgres:\/\/x/i);
  expect(env).not.toMatch(/^DIRECT_URL=/m);
  expect(env).toContain("GOOGLE_CLIENT_ID=abc");
  expect(env.match(/^DATABASE_URL=/gm)).toHaveLength(1);
  expect(env).toMatch(/^DATABASE_URL=postgres:\/\/lc_app:.+@localhost:5433\/d$/m);
  expect(env).toMatch(/^AUTH_DATABASE_URL=postgres:\/\/lc_auth:/m);
  expect(env).toMatch(/^MIGRATION_DATABASE_URL=postgres:\/\/lc_owner:/m);
});

test("relancé, ne change aucun mot de passe", () => {
  const first = buildEnvFiles({ env: before, dockerEnv: dockerBefore, random });
  const second = buildEnvFiles({ ...first, random });
  expect(second).toEqual(first);
});
```

- [ ] **Step 2:** `npx vitest run scripts/setup-env.test.mjs` → FAIL (module introuvable).
- [ ] **Step 3: Implémenter** `buildEnvFiles` et un point d'entrée qui : lit les deux fichiers, copie l'ancien `.env` dans `.env.sauvegarde.local` (sans écraser une sauvegarde existante), écrit les nouveaux, n'affiche que les **noms** des variables ajoutées ou retirées. `random` réel : `randomBytes(32).toString("base64url")`. `POSTGRES_PASSWORD` existant conservé.
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** `drizzle.config.ts` lit uniquement `MIGRATION_DATABASE_URL` et lève une erreur si l'hôte n'est ni `localhost` ni `127.0.0.1`. Compléter les deux fichiers `.example` (valeurs vides, mentions Supabase retirées). Ajouter `sauvegardes-db/` à `.gitignore`. Vérifier : `git check-ignore .env .env.docker.local .env.sauvegarde.local` liste les trois.
- [ ] **Step 6: Commit** `feat(socle): fichiers d'environnement sûrs, plus de cible Supabase`. Ne pas encore lancer le script sur les vrais fichiers.

### Task 2: Conteneurs et rôles

**Files:**
- Modify: `docker-compose.yml`, `package.json` (scripts `db:up`, `db:down`)
- Create: `infra/postgres/init/01-roles.sh`, `.gitattributes`

**Interfaces:**
- Consumes: variables de `.env.docker.local` (Task 1).
- Produces: rôles `lc_owner`, `lc_auth`, `lc_app` ; scripts `db:up` = `docker compose --env-file .env.docker.local up -d --wait`, `db:down` = `docker compose --env-file .env.docker.local down`.

- [ ] **Step 1: Sauvegarder la base actuelle** dans `sauvegardes-db/avant-socle.sql` avec `pg_dump` exécuté dans le conteneur. Vérifier : le fichier contient `CREATE TABLE public.users`.
- [ ] **Step 2: Script d'initialisation** (`01-roles.sh`, `psql -v ON_ERROR_STOP=1`, mots de passe passés par variables psql, jamais concaténés) : crée les trois rôles `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS` ; `REVOKE ALL ON DATABASE` et `ON SCHEMA public FROM PUBLIC` ; `CONNECT` aux trois ; `USAGE` sur `public` aux trois ; `CREATE` sur la base et sur `public` à `lc_owner` seul. `.gitattributes` : `*.sh text eol=lf`.
- [ ] **Step 3: Compose** : monter `./infra/postgres/init` dans `/docker-entrypoint-initdb.d` en lecture seule ; passer les trois mots de passe `LC_*` avec la forme `${VAR:?}` ; Redis avec `--requirepass` et `REDISCLI_AUTH` pour son contrôle de santé ; service `mailpit` sur `127.0.0.1:1025` et `127.0.0.1:8025`.
- [ ] **Step 4: Demander confirmation** à l'utilisateur pour détruire `appleadcortexio_pgdata` (ce qui est perdu, où est la sauvegarde). Sans un oui, s'arrêter.
- [ ] **Step 5:** `npm run env:setup`, puis `db:down`, `docker volume rm appleadcortexio_pgdata`, `db:up`. Attendu : trois services `healthy` (ou `running` pour mailpit sans contrôle).
- [ ] **Step 6: Vérifier** dans le conteneur : `select rolname, rolsuper, rolbypassrls from pg_roles where rolname like 'lc\_%'` → trois lignes, tout à `f`. `http://127.0.0.1:8025` répond.
- [ ] **Step 7: Commit** `feat(socle): conteneurs et rôles à droits limités`.

### Task 3: Droits, cloisonnement et accès serveur

**Files:**
- Create: `drizzle/0003_securite_roles_rls.sql` (via `npx drizzle-kit generate --custom --name=securite_roles_rls`, puis rempli)
- Modify: `src/server/db/database.server.ts`
- Create: `src/server/db/with-user.server.ts`, `vitest.db.config.ts` (`include: ["src/**/*.itest.ts"]`, environnement node)
- Test: `src/server/db/isolation.itest.ts`
- Modify: `package.json` (script `"test:db": "vitest run -c vitest.db.config.ts"`)

**Interfaces:**
- Produces:
  - `getDatabase()` : connexion `DATABASE_URL`
  - `getAuthDatabase()` : connexion `AUTH_DATABASE_URL`, même type
  - `withUser<T>(userId: string, work: (tx: UserTransaction) => Promise<T>): Promise<T>` ; `UserTransaction` est le type de transaction de Drizzle ; lève `Error("Identifiant utilisateur invalide.")` hors format UUID ; déclare `app.user_id` avec `set_config(..., true)`

- [ ] **Step 1: Tests qui échouent** (`import "dotenv/config"` ; deux utilisateurs A et B créés avec `getAuthDatabase()`, supprimés en `afterAll`) :

```ts
test("A ne voit que ses prospects", …)           // withUser(A) select prospects → seulement ceux de A
test("A ne peut ni modifier ni supprimer ceux de B", …) // update/delete visant l'id de B → 0 ligne, B intact
test("A ne peut pas créer au nom de B", …)       // insert userId: B → rejects /row-level security/
test("A ne peut pas lire le compte de B", …)     // select users → uniquement A
test("sans utilisateur, rien n'est visible", …)  // après un withUser, 10 select directs sur prospects, mail_accounts, users → 0 ligne, aucune erreur
test("identifiant invalide refusé", …)           // withUser("") et withUser("1 or 1=1") rejects /invalide/
test("erreur dans le travail : tout est annulé", …)
test("lc_app ne lit pas les secrets d'authentification", …) // auth_accounts, auth_sessions, auth_verifications, sessions, auth_identities → permission denied
test("lc_app ne change ni plan, ni email, ni email_verified", …) // permission denied ; first_name accepté
test("lc_auth ne lit pas les données métier", …) // prospects, mail_accounts → permission denied
test("toute table avec user_id est cloisonnée", …)
```

Le dernier interroge le catalogue : chaque table de `public` ayant une colonne `user_id`, hors `auth_accounts`, `auth_sessions`, `sessions`, `auth_identities`, doit avoir `relrowsecurity` et `relforcerowsecurity` à vrai ; `users` aussi ; les quatre exclues ne doivent accorder aucun privilège à `lc_app`.

- [ ] **Step 2:** `npm run db:generate` → « No schema changes » (sinon s'arrêter et signaler). `npm run test:db` → FAIL.
- [ ] **Step 3: Migration.** Fonction `app_user_id()` : `nullif(current_setting('app.user_id', true), '')::uuid`. Droits :

| Table | `lc_auth` | `lc_app` |
|---|---|---|
| `users` | select, insert, update, delete ; politique `using (true)` | select ; update des seules colonnes `first_name, last_name, full_name, avatar_url, locale, updated_at, last_login_at` ; politique `id = app_user_id()` |
| `auth_accounts`, `auth_sessions`, `auth_verifications`, `sessions`, `auth_identities` | select, insert, update, delete | aucun |
| `prospects`, `mail_accounts` | aucun | select, insert, update, delete ; politique `user_id = app_user_id()` en `using` et `with check` |

`enable` et `force row level security` sur `users`, `prospects`, `mail_accounts`. Chaque politique est limitée à son rôle (`TO`).

- [ ] **Step 4: Implémenter** `getAuthDatabase` et `withUser`.
- [ ] **Step 5:** `npm run db:migrate` puis `npm run test:db` → tous PASS.
- [ ] **Step 6: Commit** `feat(socle): cloisonnement par utilisateur dans la base`.

### Task 4: Brancher le code existant

**Files:**
- Modify: `src/server/auth/auth.server.ts`, `src/server/auth/better-auth.server.ts`, `src/server/mail/gmail.server.ts`, `src/server/prospects/prospects.functions.ts`
- Test: `src/server/db/app-access.itest.ts`

**Interfaces:**
- Consumes: `getAuthDatabase`, `withUser` (Task 3).
- Produces: aucune signature publique modifiée.

- [ ] **Step 1: Test qui échoue** : un utilisateur réel avec une session héritée (ligne `sessions`, empreinte HMAC avec `SESSION_SECRET`) → `getCurrentUser(request)` le renvoie ; `handleAuthRequest` en `PATCH /api/me` (origine `APP_URL`) change son prénom en base ; origine étrangère → 403.
- [ ] **Step 2:** `npm run test:db` → FAIL (permission denied sur `sessions`).
- [ ] **Step 3: Rebrancher.** Sessions, identités, recherche d'utilisateur, création Google et adaptateur Better Auth : `getAuthDatabase()`. Mise à jour du profil, comptes Gmail et prospects : `withUser(user.id, …)`, en gardant les filtres `userId` existants. Les fonctions Gmail qui mettent à jour par `account.id` seul reçoivent aussi `userId`. Aucun appel réseau à l'intérieur d'une transaction.
- [ ] **Step 4:** `npm run test:db` → PASS ; `npx tsc --noEmit -p .` → 26 ou moins ; `npm test` → pas de nouvel échec.
- [ ] **Step 5: Vérifier dans le navigateur** : `/auth/dev-login` mène à `/app`, qui s'affiche sans erreur serveur dans les journaux ; `/app/emails` aussi.
- [ ] **Step 6: Commit** `feat(socle): le code utilise les rôles limités`.

### Task 5: Guide Docker

**Files:**
- Create: `doc/backend/guide-docker.md`

- [ ] **Step 1: Écrire** en français pour un débutant : image, conteneur, volume, port, Compose, appliqués à ce projet ; le schéma des services ; les trois rôles de la base ; commandes (démarrer, arrêter, état, journaux, migrer, tester, ouvrir Mailpit, sauvegarder, restaurer), chacune seule dans un bloc `powershell` ; ce qu'il ne faut jamais faire (`down -v`, publier un port sans `127.0.0.1`, commiter un `.env`).
- [ ] **Step 2: Vérifier** chaque commande non destructive en l'exécutant.
- [ ] **Step 3: Commit** `docs(socle): guide Docker`.

## Après la partie 1

Démonstration à l'utilisateur (services, tests de cloisonnement qui passent, application qui tourne) et accord avant d'écrire le plan de la partie 2. La session de développement et l'ancien code de connexion restent jusqu'à la partie 2.
