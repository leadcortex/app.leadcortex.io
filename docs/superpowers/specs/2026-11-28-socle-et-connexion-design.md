# Socle sécurisé, connexion et arrivée dans l'app

Date : 28/11/2026. Statut : en attente de validation.

## Pourquoi

La connexion est la porte d'entrée visée par les pirates. Vous voulez qu'un visiteur puisse créer un compte, se connecter, répondre aux premières questions et arriver sur la page d'accueil de l'app, avec des données réellement enregistrées dans votre propre base (sans Supabase), et qu'aucun utilisateur, faux administrateur ou erreur de configuration ne donne accès aux données d'un autre. Vous voulez aussi apprendre Docker en route.

## Objectifs

1. Inscription et connexion par e-mail + mot de passe, et par Google.
2. Confirmation de l'adresse e-mail, mot de passe oublié, déconnexion.
3. Une base PostgreSQL à vous, sous Docker, avec des droits limités et un cloisonnement par utilisateur vérifié par la base elle-même.
4. Les réponses de l'onboarding sont enregistrées et relues.
5. `/app` et `/onboarding` sont inaccessibles sans session valide.
6. Chaque partie est testée avant la suivante, y compris des tests qui essaient de tricher.
7. Un guide Docker en français, avec les commandes utiles.

## Non-objectifs

- Mise en ligne (hébergeur, nom de domaine, HTTPS, vrai service d'envoi d'e-mails). Tout tourne sur votre PC.
- Double authentification, LinkedIn, Apple, équipes ou organisations, écran d'administration.
- Journal d'audit en base, sauvegardes automatiques, suppression de compte en libre-service.
- Brancher les autres écrans (prospects, entreprises, séquences…) et le backend Go de l'Academy.
- Récupérer des données depuis Supabase.

## Anti-objectifs (échec même si « ça marche »)

- Un utilisateur peut lire ou modifier une ligne d'un autre, même avec un identifiant deviné ou une requête forgée.
- L'application se connecte à la base en super-administrateur.
- Un raccourci permet d'entrer sans mot de passe (compte de test automatique compris).
- Un mot de passe, une clé API ou un jeton apparaît en clair en base (hors jetons de session, voir « Limites »), dans les journaux, dans le navigateur ou dans Git.
- La réponse à l'inscription, à la connexion ou au mot de passe oublié révèle qu'une adresse a un compte.

## Constats sur l'existant

- Pages `/login` et `/signup`, Better Auth 1.7.15, Drizzle, `docker-compose.yml` (Postgres, Redis) déjà présents.
- Deux systèmes de connexion coexistent : `src/server/auth/auth.server.ts` (Google et sessions faits maison, session de développement) et Better Auth (désactivé : `BETTER_AUTH_ENABLED` absent).
- `.env` contient deux `DIRECT_URL` ; la dernière vise Supabase, et `drizzle.config.ts` l'utilise. `npm run db:migrate` toucherait donc Supabase.
- Le rôle utilisé en local est super-utilisateur. Aucune table n'a de « row level security ».
- `/onboarding` n'est pas protégé et n'enregistre rien. Il demande des clés API de fournisseurs d'IA.
- La base locale contient un utilisateur.
- `.env` et `.env.docker.local` n'apparaissent pas dans l'historique Git.

## Approches envisagées

| Approche | Apport | Coût |
|---|---|---|
| **A. Better Auth** (retenue par vous) | Hachage, confirmation, réinitialisation, Google et limites d'essais déjà écrits et maintenus | Dépendance à suivre, réglages à vérifier un par un |
| B. Tout écrire nous-mêmes | Contrôle de chaque ligne | Beaucoup plus long, risque de faille élevé |
| C. Serveur d'identité séparé (Keycloak, Authentik) | Très solide | Lourd à apprendre et héberger, pages moins personnalisables |

Raison du choix : la sécurité écrite à la main est la source de failles la plus courante.

## Conception

### Conteneurs

```
Navigateur ──> app ──> postgres   (données, volume pgdata)
                │
                ├────> redis      (compteurs d'essais, volume redisdata)
                └────> mailpit    (fausse boîte mail, consultable sur votre PC)
```

- Tous les ports publiés sont liés à `127.0.0.1`.
- Redis exige un mot de passe.
- Pendant le développement, l'application tourne avec `npm run dev` et les trois services sous Docker. Un conteneur `app` est ajouté à la fin de la partie 3, activé par un profil Compose.
- Les secrets vivent dans des fichiers ignorés par Git ; des fichiers `.example` sans valeur réelle les documentent.

### Rôles de la base

| Rôle | Sert à | Droits |
|---|---|---|
| super-utilisateur | création initiale seulement | jamais utilisé par l'application |
| `lc_owner` | migrations | possède les tables |
| `lc_auth` | Better Auth uniquement | table des utilisateurs et tables d'authentification, rien d'autre |
| `lc_app` | le reste de l'application | aucune lecture des mots de passe, sessions et jetons ; uniquement les lignes de l'utilisateur connecté |

- « Row level security » forcée sur les tables métier (profil d'onboarding, clés API, prospects, comptes mail) et sur `users` côté `lc_app`.
- Un seul helper serveur ouvre une transaction, y déclare l'utilisateur connecté (valeur limitée à la transaction) puis exécute les requêtes. Sans utilisateur déclaré, aucune ligne n'est visible.
- `lc_app` ne peut pas modifier `plan`, `email` ni `email_verified`.

### Connexion (Better Auth, seule porte)

- Le code Google et les sessions faits maison, les tables `sessions` et `auth_identities` et `/auth/dev-login` sont supprimés. Les fichiers Gmail et Prospects qui en dépendent sont rebranchés sur la session Better Auth.
- Les drapeaux `BETTER_AUTH_ENABLED` / `VITE_BETTER_AUTH_ENABLED` disparaissent.
- Adresse confirmée obligatoire avant tout accès. Liens à usage unique et à durée courte, jetons de vérification hachés en base.
- Réinitialiser le mot de passe ferme toutes les sessions.
- Mot de passe : 12 caractères minimum, refus des mots de passe déjà divulgués (extension `haveibeenpwned`).
- Limite d'essais sur connexion, inscription, mot de passe oublié et renvoi d'e-mail, comptée dans Redis, par adresse IP et sans faire confiance à un en-tête que le visiteur peut fabriquer.
- Cookies `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS. Contrôle d'origine sur les écritures.
- Google : jetons chiffrés en base ; aucun rattachement automatique à un compte existant dont l'adresse n'est pas confirmée.
- En-têtes de sécurité (CSP, anti-intégration en cadre, `nosniff`, `Referrer-Policy`).
- Aucune extension d'administration de Better Auth.

### Écrans

- On garde l'apparence actuelle de `/login` et `/signup`.
- Boutons LinkedIn et Apple retirés.
- Ajouts dans le même style : « vérifiez votre boîte mail », « mot de passe oublié », « nouveau mot de passe ».
- Les règles « majuscule, chiffre, caractère spécial » sont remplacées par la longueur minimale.
- Messages d'erreur en français, identiques que le compte existe ou non.

### Arrivée dans l'app

- Table de profil : rôle, client idéal, canal, secteur, objectif, ton, proposition de valeur, objections, date de fin ou de saut du questionnaire.
- Après la première connexion : `/onboarding` tant qu'il n'est ni terminé ni passé, puis `/app`.
- Les clés API sont chiffrées (AES-256-GCM, clé hors base). Le navigateur n'en revoit que les 4 derniers caractères. Elles ne sont pas encore utilisées.
- Toutes les entrées sont validées côté serveur (Zod, longueurs maximales, champs inconnus refusés).

### Les trois parties, dans l'ordre

1. **Socle** : correction du `.env`, conteneurs, rôles, nouvelles migrations, tests de cloisonnement, guide Docker.
2. **La porte** : Better Auth seul, e-mails vers Mailpit, Google, limites, écrans, tests d'attaque.
3. **L'arrivée** : onboarding enregistré, redirections, conteneur `app`, revue de sécurité de l'ensemble.

Chaque partie se termine par une démonstration et votre accord avant la suivante.

### Tests

- Cloisonnement, sur la vraie base Docker : lire, modifier, supprimer ou créer au nom d'un autre doit échouer ; `lc_app` ne peut pas lire les mots de passe.
- Connexion : adresse non confirmée refusée, lien réutilisé ou expiré refusé, essais répétés bloqués, réponses identiques pour adresse connue et inconnue, origine étrangère refusée.
- Parcours complet dans le navigateur : inscription, e-mail dans Mailpit, onboarding, accueil, déconnexion, reconnexion.

## Limites à connaître

- Celui qui contrôle le serveur peut techniquement lire la base. Les droits limités empêchent l'application et ses utilisateurs de le faire, pas le propriétaire de la machine.
- Better Auth garde les jetons de session tels quels en base ; seul `lc_auth` peut les lire.
- Le cloisonnement de la base protège contre un filtre oublié, un identifiant deviné ou une requête hors `withUser`. Il ne résiste pas à une injection SQL ou à du code exécuté sur la connexion `lc_app` : celle-ci peut déclarer l'identifiant d'un autre utilisateur, s'il le connaît. Les requêtes doivent toujours rester paramétrées, et les identifiants d'utilisateurs ne doivent pas être exposés aux autres. Les mots de passe et sessions restent hors de portée dans ce cas.
- « Aucune lecture des jetons » désigne les jetons de connexion ; `lc_app` lit les jetons Gmail chiffrés de l'utilisateur déclaré.
- Aucun système n'est « sans faille ». La mise en ligne demandera sa propre étape de sécurité (HTTPS, pare-feu, sauvegardes, mises à jour).

## À faire par vous

- Google Cloud : autoriser l'adresse de retour `http://localhost:3000/api/auth/callback/google`.
- Si Supabase n'est plus utilisé : changer son mot de passe ou supprimer le projet.

## Propositions à vérifier (mes choix, pas les vôtres)

1. Rien n'est repris de Supabase, et ses lignes sont retirées du `.env`.
2. La base locale est sauvegardée dans un fichier puis recréée à neuf (confirmation demandée au moment de le faire).
3. Mot de passe de 12 caractères sans règle de composition. La vérification des fuites envoie à un service externe les 5 premiers caractères d'une empreinte, jamais le mot de passe.
4. La session de développement sans mot de passe est supprimée ; un compte de test normal la remplace.
5. Boutons LinkedIn et Apple retirés.

## Laissé au constructeur

`/api/me` (lecture et nom du profil) conservé sur la nouvelle session ; sans identifiants Google, la connexion par e-mail doit rester utilisable. Noms internes, découpage des fichiers, durées exactes des liens et seuils de limite d'essais, façon de lancer le serveur de production dans le conteneur `app`, vérification dans la version installée de chaque option Better Auth citée.
