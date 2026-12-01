# Guide Docker de LeadCortex

Ce guide est fait pour débuter. Il explique Docker avec les services de ce projet.

Toutes les commandes se tapent dans PowerShell, sous Windows. Docker Desktop doit être ouvert.

Placez-vous d'abord dans le dossier du projet :

```powershell
cd C:\Users\user\Documents\Projet\app.leadcortex.io
```

## 1. Les mots à connaître

**Image.** C'est un modèle prêt à l'emploi. Il contient un programme et tout ce qu'il lui faut. Ici : `postgres:16-alpine`, `redis:7-alpine` et `axllent/mailpit:v1.30`.

**Conteneur.** C'est une image en train de tourner. On peut l'arrêter, le supprimer et le recréer. Ce qu'il garde seulement en lui est perdu quand on le supprime.

**Volume.** C'est un espace de rangement qui survit au conteneur. Ici :

- `pgdata` garde la base de données ;
- `redisdata` garde les données de Redis.

Docker les affiche avec le préfixe `appleadcortexio_`. Mailpit n'a pas de volume : ses e-mails disparaissent quand le conteneur est supprimé.

**Port.** C'est une porte numérotée pour parler à un programme. `127.0.0.1:5433:5432` veut dire : la porte 5433 de votre PC mène à la porte 5432 du conteneur. `127.0.0.1` veut dire : seul votre PC peut entrer.

**Compose.** C'est l'outil qui démarre plusieurs conteneurs ensemble. La liste est dans le fichier `docker-compose.yml`.

## 2. Les services du projet

```text
Votre PC (Windows)

  Application (npm run dev)
  Vos commandes (npm, docker)
        |
        |  127.0.0.1 seulement
        |
  +-----+------------- Docker --------------------------+
  |                                                    |
  |  5433        -> postgres  (base)    -> pgdata      |
  |  6379        -> redis     (tâches)  -> redisdata   |
  |  1025 / 8025 -> mailpit   (faux e-mails)           |
  |                                                    |
  +----------------------------------------------------+
```

- **postgres** : la base de données.
- **redis** : compte les essais de connexion (partie 11). Les tâches de fond viendront plus tard.
- **mailpit** : une fausse boîte e-mail pour les tests. Rien ne part sur Internet. Port 1025 pour envoyer, port 8025 pour lire. Les e-mails de connexion arrivent ici.

L'application, elle, ne tourne pas dans Docker.

## 3. Les mots de passe

- `.env.docker.local` : les mots de passe lus par Docker.
- `.env` : les adresses et réglages lus par l'application.

Ces deux fichiers restent sur votre PC. Ne les montrez à personne.

Compose a besoin de l'option `--env-file .env.docker.local`. Sans elle, `docker compose ...` s'arrête avec l'erreur `required variable ... is missing`. Les commandes `npm run db:up` et `npm run db:down` l'ajoutent pour vous.

## 4. Les rôles de la base

Un rôle est un compte à l'intérieur de la base. Le projet en utilise trois, aux droits limités.

| Rôle       | Sert à                                         | Variable dans `.env`     |
| ---------- | ---------------------------------------------- | ------------------------ |
| `lc_owner` | Créer et modifier les tables (migrations)      | `MIGRATION_DATABASE_URL` |
| `lc_auth`  | La connexion : utilisateurs et sessions        | `AUTH_DATABASE_URL`      |
| `lc_app`   | Les données métier : prospects, comptes e-mail | `DATABASE_URL`           |

Il existe aussi un compte administrateur, défini par `POSTGRES_USER`. Il a tous les droits. L'application ne doit jamais l'utiliser. Il sert aux sauvegardes.

**RLS (sécurité par ligne).** Avec le rôle `lc_app`, la base ne montre à chaque utilisateur que ses propres lignes. Cela concerne `users`, `prospects` et `mail_accounts`. Les règles sont dans `drizzle/0003_securite_roles_rls.sql`.

**Ce que la RLS protège :** un filtre oublié dans le code, ou un identifiant deviné.

**Ce qu'elle ne protège pas :** une injection SQL sur la connexion de l'application. Une injection SQL, c'est un texte piégé qui devient une commande. La personne pourrait alors se faire passer pour un autre utilisateur. Le code doit donc toujours utiliser des requêtes paramétrées.

**Création des rôles.** Le script `infra/postgres/init/01-roles.sh` les crée. Il ne s'exécute que si le volume `pgdata` est vide. Le modifier ne change rien à une base existante. Changer un mot de passe de la base (`POSTGRES_PASSWORD` ou `LC_..._PASSWORD`) dans `.env.docker.local` non plus. `REDIS_PASSWORD`, lui, est pris en compte au prochain `npm run db:up`. Lancez alors aussi `npm run env:setup`, pour mettre `REDIS_URL` à jour.

## 5. Les commandes de tous les jours

### Première installation

Installez d'abord les paquets du projet :

```powershell
npm install
```

Créez ensuite les réglages :

```powershell
npm run env:setup
```

La commande crée ou complète les réglages de la base dans `.env` et `.env.docker.local`. Les mots de passe déjà présents sont gardés. Si `.env` n'existe pas, elle part de `.env.example`. Elle crée aussi `APP_URL`, `BETTER_AUTH_SECRET` et `SMTP_FROM` s'ils manquent ou sont vides. Une valeur déjà remplie ne change pas.

Lancez ensuite « Démarrer », puis « Migrer ».

### Démarrer

```powershell
npm run db:up
```

La commande attend que les services soient prêts (`Healthy`).

### Arrêter

```powershell
npm run db:down
```

Les conteneurs sont supprimés. Les volumes, donc la base, sont gardés.

### Voir l'état

```powershell
docker compose --env-file .env.docker.local ps
```

Chaque service doit afficher `healthy`.

### Lire les journaux

Les journaux sont les messages écrits par les services.

```powershell
docker compose --env-file .env.docker.local logs --tail 50
```

Pour suivre un seul service en direct :

```powershell
docker compose --env-file .env.docker.local logs -f postgres
```

Appuyez sur `Ctrl+C` pour quitter. Le service continue de tourner.

### Redémarrer la base

```powershell
docker compose --env-file .env.docker.local restart postgres
```

### Migrer

Une migration est un changement de structure de la base. Cette commande applique celles qui manquent.

```powershell
npm run db:migrate
```

Un message `NOTICE ... already exists, skipping` est normal. La ligne importante est `migrations applied successfully`.

### Tester la base

La base doit être démarrée et migrée. Les tests vérifient surtout qu'un utilisateur ne voit pas les données d'un autre.

```powershell
npm run test:db
```

### Ouvrir Mailpit

```powershell
Start-Process http://127.0.0.1:8025
```

## 6. Sauvegarder

N'utilisez jamais `>` ni `<` pour une sauvegarde. Windows PowerShell 5.1 peut abîmer le texte et les accents. On écrit le fichier dans le conteneur, puis on le copie.

La base doit être démarrée. Faites les quatre étapes dans l'ordre.

1. Créer le dossier des sauvegardes :

```powershell
New-Item -ItemType Directory -Force sauvegardes-db
```

2. Créer la sauvegarde dans le conteneur :

```powershell
docker compose --env-file .env.docker.local exec -T postgres sh -c 'pg_dump -U $POSTGRES_USER -d $POSTGRES_DB -Fc -f /tmp/leadcortex.dump'
```

3. La copier sur votre PC, avec la date dans le nom :

```powershell
docker compose --env-file .env.docker.local cp postgres:/tmp/leadcortex.dump "sauvegardes-db/leadcortex-$(Get-Date -Format yyyy-MM-dd-HHmm).dump"
```

4. Effacer la copie restée dans le conteneur :

```powershell
docker compose --env-file .env.docker.local exec -T postgres rm /tmp/leadcortex.dump
```

Gardez les apostrophes simples `'...'` telles quelles.

Une sauvegarde contient des données personnelles. Git ignore le dossier `sauvegardes-db`. Ne l'envoyez à personne. Elle ne contient ni les rôles, ni Redis, ni vos fichiers `.env`.

## 7. Restaurer

Voir les sauvegardes disponibles :

```powershell
Get-ChildItem sauvegardes-db
```

Dans les commandes suivantes, remplacez `NOM-DU-FICHIER.dump` par le vrai nom.

### Copier la sauvegarde dans le conteneur

```powershell
docker compose --env-file .env.docker.local cp "sauvegardes-db/NOM-DU-FICHIER.dump" postgres:/tmp/restauration.dump
```

### Essai sans risque (conseillé)

On restaure dans une base temporaire. La vraie base n'est pas touchée.

1. Créer la base temporaire :

```powershell
docker compose --env-file .env.docker.local exec -T postgres sh -c 'createdb -U $POSTGRES_USER restore_check'
```

2. Y restaurer la sauvegarde :

```powershell
docker compose --env-file .env.docker.local exec -T postgres sh -c 'pg_restore -U $POSTGRES_USER -d restore_check --exit-on-error --single-transaction /tmp/restauration.dump'
```

Aucun message veut dire que tout va bien.

3. Supprimer la base temporaire. Tapez bien `restore_check`.

```powershell
docker compose --env-file .env.docker.local exec -T postgres sh -c 'dropdb -U $POSTGRES_USER restore_check'
```

### Remplacer la vraie base

**Attention : les données actuelles sont remplacées par celles de la sauvegarde.** Avant de continuer :

- faites une nouvelle sauvegarde (partie 6) ;
- arrêtez l'application (`Ctrl+C` dans sa fenêtre).

```powershell
docker compose --env-file .env.docker.local exec -T postgres sh -c 'pg_restore -U $POSTGRES_USER -d $POSTGRES_DB --clean --if-exists --single-transaction /tmp/restauration.dump'
```

Tout est fait d'un bloc. En cas d'erreur, rien ne change. Une erreur est possible si la base a reçu de nouvelles tables depuis la sauvegarde. Dans ce cas, demandez de l'aide.

Vérifiez ensuite :

```powershell
npm run db:migrate
```

```powershell
npm run test:db
```

### Nettoyer

```powershell
docker compose --env-file .env.docker.local exec -T postgres rm /tmp/restauration.dump
```

### La sauvegarde `avant-socle.sql`

Le fichier `sauvegardes-db/avant-socle.sql` date d'avant les rôles et la RLS. Il suit **l'ancienne organisation**. Ne le restaurez pas tel quel sur la base actuelle. Vous pourriez avoir des erreurs, ou perdre des protections. Gardez-le comme archive. Pour récupérer des données dedans, demandez de l'aide.

## 8. Ce qu'il ne faut jamais faire

- **Ne tapez pas `down -v`.** L'option `-v` supprime les volumes. Toute la base est perdue.
- Ne supprimez pas les volumes dans Docker Desktop. N'utilisez pas `docker volume prune` ni `docker system prune --volumes`.
- Ne publiez pas un port sans `127.0.0.1`. Écrire `"5433:5432"` peut ouvrir la base à tout le réseau.
- Ne commitez jamais un fichier `.env`, `.env.docker.local` ou `.env.sauvegarde.local`. Les fichiers d'exemple, sans vraie valeur, sont permis.
- Ne partagez pas la sortie de `docker compose ... config` : elle affiche les mots de passe.
- Ne donnez pas à l'application le compte administrateur de la base.

## 9. À faire un jour

Le fichier `.env.sauvegarde.local` est une copie de votre ancien `.env`. Il contient encore les anciens identifiants Supabase. Quand vous n'en avez plus besoin, supprimez-le vous-même. Vérifiez d'abord que vous n'avez rien à y reprendre.

## 10. En cas de problème

| Message ou symptôme                             | Que faire                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `required variable ... is missing`              | Ajoutez `--env-file .env.docker.local`, ou utilisez `npm run db:up` |
| Docker ne répond pas                            | Ouvrez Docker Desktop et attendez qu'il soit prêt                   |
| `port is already allocated`                     | Un autre programme utilise la porte. Fermez-le                      |
| Un service n'est pas `healthy`                  | Lisez ses journaux                                                  |
| PowerShell bloque `npm` (stratégie d'exécution) | Tapez `npm.cmd` à la place de `npm`                                 |

Exemple :

```powershell
npm.cmd install
```

## 11. Se connecter en local

Il n'y a pas de compte prêt à l'emploi. Vous créez le vôtre, comme un vrai utilisateur.

### Démarrer l'application

Docker Desktop doit être ouvert. Démarrez les services :

```powershell
npm run db:up
```

Appliquez les migrations :

```powershell
npm run db:migrate
```

Lancez l'application :

```powershell
npm run dev
```

Laissez cette fenêtre ouverte. Dans le navigateur, ouvrez `http://localhost:3000/signup`. Gardez bien `localhost` : avec `127.0.0.1`, la connexion ne marche pas.

### Créer son compte

1. Saisissez votre nom, votre e-mail et un mot de passe d'au moins 12 caractères, deux fois. Un mot de passe connu des fuites de données est refusé.

   L'inscription et la réinitialisation du mot de passe ont besoin d'Internet (vérification des mots de passe fuités) : sans connexion, elles échouent.
2. Ouvrez Mailpit, la fausse boîte e-mail. L'e-mail n'arrive pas dans votre vraie boîte.

```powershell
Start-Process http://127.0.0.1:8025
```

3. Ouvrez l'e-mail « Confirmez votre adresse e-mail LeadCortex » et cliquez sur son lien. Il est valable une heure.
4. Connectez-vous sur `http://localhost:3000/login`.

Tant que l'adresse n'est pas confirmée, la connexion répond comme pour un mauvais mot de passe. C'est voulu : personne ne peut deviner quels comptes existent. Cherchez alors l'e-mail dans Mailpit.

### Mot de passe oublié

Cliquez sur « Mot de passe oublié ? » sur la page de connexion. Le lien arrive dans Mailpit. Il est valable 30 minutes et ne sert qu'une fois. Après le changement, les anciennes sessions sont fermées.

### Les limites d'essais

| Action                                                   | Limite              |
| -------------------------------------------------------- | ------------------- |
| Se connecter                                             | 5 essais par minute |
| Créer un compte                                          | 5 essais par heure  |
| Demander un e-mail (confirmation ou mot de passe oublié) | 3 essais par heure  |

Si vous dépassez une limite, attendez.

**Si Redis est arrêté, la connexion est refusée.** Redis compte les essais. Sans lui, l'application refuse par prudence. Relancez les services avec `npm run db:up`.

### Activer la connexion Google (facultatif)

Cette étape se fait par vous, dans la console Google Cloud (`https://console.cloud.google.com`).

1. Ouvrez « API et services », puis « Identifiants ».
2. Créez un « ID client OAuth » de type « Application Web », ou ouvrez celui que vous avez déjà.
3. Dans « URI de redirection autorisés », ajoutez exactement :

```text
http://localhost:3000/api/auth/callback/google
```

4. Copiez l'identifiant du client dans `GOOGLE_CLIENT_ID` et son secret dans `GOOGLE_CLIENT_SECRET`, dans `.env`. Ne les montrez à personne.
5. Arrêtez l'application (`Ctrl+C`) puis relancez `npm run dev`.

La lecture de Gmail utilise une autre adresse : `http://localhost:3000/auth/gmail/callback`. Gardez-la si vous vous en servez.

**Un compte créé avec un mot de passe ne peut pas se connecter ensuite avec Google avec la même adresse.** C'est une protection contre le vol de compte. Continuez avec votre mot de passe.

## 12. Lancer l'application dans Docker

D'habitude, l'application tourne avec `npm run dev`. On peut aussi la lancer dans un conteneur, comme en production.

```powershell
npm run app:up
```

Cette commande fabrique l'image `leadcortex-app:local`, puis démarre la base, Redis, Mailpit et l'application. La première fois, comptez plusieurs minutes. Ouvrez ensuite http://localhost:3000 (pas `127.0.0.1`, sinon les formulaires sont refusés).

Pour arrêter seulement l'application :

```powershell
npm run app:down
```

Arrêtez `npm run dev` avant : les deux utilisent le port 3000.

**Ce qui se passe.**

- L'image est fabriquée en plusieurs étapes. La dernière ne garde que le code compilé et les paquets utiles. Le programme tourne avec l'utilisateur `node`, pas `root`, et ne peut rien écrire.
- Aucun fichier `.env*` n'entre dans l'image (voir `.dockerignore`). Les mots de passe sont lus au démarrage dans `.env.docker.local` et `.env`, puis donnés au conteneur.
- Dans Docker, l'application parle à `postgres`, `redis` et `mailpit` par leur nom, sur le réseau interne.
- Le port est lié à `127.0.0.1:3000` : seul votre PC peut entrer.

**Les deux réglages propres au conteneur local.**

- `DATABASE_SSL=disable` : pas de chiffrement vers la base. Accepté seulement pour le nom d'hôte `postgres` (le service Docker). Avec une autre adresse, l'application refuse de se connecter à la base.
- `APP_LOCAL_HTTP=true` : autorise `http://` en mode production. Accepté seulement pour `localhost`. En vraie production, n'utilisez jamais ces deux réglages.

**Limites connues.**

- Docker Desktop masque l'adresse réelle du visiteur : toutes les requêtes semblent venir de la même adresse. La limite d'essais de connexion compte donc tout le monde ensemble. Pour un seul utilisateur local, ce n'est pas gênant. Derrière un vrai serveur avec un proxy inverse, réglez `TRUSTED_PROXY` (ci-dessous).
- `TRUSTED_PROXY` (désactivé par défaut) : à `false` ou vide, l'application prend l'adresse de la connexion et ignore `X-Forwarded-For`. À `true`, elle prend uniquement la dernière adresse de `X-Forwarded-For`, celle ajoutée par le proxy. Ne l'activez que si un seul proxy de confiance est devant l'application et qu'on ne peut pas la joindre sans passer par lui, sinon un visiteur peut inventer son adresse et contourner la limite d'essais.
- L'en-tête HSTS est envoyé, mais les navigateurs l'ignorent en `http://`. Il ne bloque pas `localhost`.
- Les mots de passe de `.env.docker.local` sont placés dans des adresses de connexion. Ceux créés par `npm run env:setup` conviennent. Un mot de passe choisi à la main avec `@`, `/` ou `:` casserait l'adresse.
