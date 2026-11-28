# Authentification et accès Gmail (LeadCortex)

> État au 29/11/2026. Pour lancer l'application et créer son compte en local, voir `doc/backend/guide-docker.md`, partie 11.
> Relire le code avant de modifier quoi que ce soit : ce document peut prendre du retard.

---

## 1. Vue d'ensemble

- **Une seule porte de connexion** : Better Auth, monté sur `/api/auth/*` (`frontend/routes/api/auth/$.ts` → `src/server/auth/better-auth.server.ts`).
- **Deux façons d'entrer** : e-mail et mot de passe (toujours actif), Google (actif seulement si `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` sont renseignés).
- **Gmail est séparé de la connexion** : l'accès en lecture à la boîte se donne après coup, depuis les intégrations (`/auth/gmail`).
- **Base** : PostgreSQL dans Docker (plus de Supabase). Redis (limites d'essais) et Mailpit (e-mails de développement) tournent aussi dans Docker.

---

## 2. Connexion par e-mail et mot de passe

| Étape | Comportement |
| --- | --- |
| Inscription | Mot de passe de 12 caractères minimum, refusé s'il figure dans une fuite connue (Have I Been Pwned). Aucune connexion automatique. |
| Vérification | Un lien valable 1 h est envoyé ; sans vérification, la connexion répond comme un mauvais mot de passe. |
| Adresse déjà prise | La réponse est la même que pour une nouvelle adresse ; le titulaire reçoit un e-mail l'invitant à se connecter. |
| Mot de passe oublié | Lien valable 30 min vers `/reset-password` ; toutes les sessions sont fermées après le changement. |
| Durée minimale | Connexion, inscription et demande de réinitialisation répondent en au moins 400 ms, pour ne pas révéler si un compte existe. |

Les jetons de vérification sont stockés sous forme d'empreinte. Les jetons de session ne sont jamais renvoyés dans le corps des réponses.

---

## 3. Connexion Google

- Scopes : `openid email profile` uniquement.
- URI de redirection à déclarer dans la console Google : `http://localhost:3000/api/auth/callback/google` (en local).
- Les jetons OAuth enregistrés par Better Auth sont chiffrés (`encryptOAuthTokens`).
- **Pas de liaison implicite** : un compte créé avec un mot de passe ne peut pas être ouvert par Google avec la même adresse.
- En cas d'erreur, retour sur `/login`.

---

## 4. Session et protection des pages

- Cookie de session Better Auth : `HttpOnly`, `SameSite=Lax`, `Secure` dès que `APP_URL` est en HTTPS. Rien dans `localStorage`.
- `getCurrentUser(request)` (`src/server/auth/session.server.ts`) renvoie l'utilisateur seulement si son e-mail est vérifié.
- `/app/*` exige une session et un questionnaire d'arrivée terminé ou passé (`requireOnboardedUserForRequest`) ; sinon redirection vers `/login` ou `/onboarding`.
- Profil courant : `GET /api/me` ; mise à jour du prénom et du nom : `PATCH /api/me` (même origine exigée, corps limité à 4 Ko).
- `avatarUrl` n'accepte qu'une adresse `https://`, à l'inscription comme via `update-user`.

---

## 5. Écritures et origine

- Toute fonction serveur appelée en écriture (`POST`, `PUT`, `PATCH`, `DELETE`) doit venir de l'origine `APP_URL` : un middleware dans `src/start.ts` (`originGuard`) répond 403 sinon.
- Les fonctions et routes d'écriture vérifient aussi elles-mêmes la session et l'origine (`isSameOriginRequest`), et valident leurs entrées avec Zod (longueurs maximales).
- Better Auth applique sa propre vérification d'origine sur `/api/auth/*`.

---

## 6. Limites d'essais (Redis)

| Action | Limite |
| --- | --- |
| Connexion | 5 par minute |
| Inscription | 5 par heure |
| Demande de réinitialisation, renvoi du lien de vérification | 3 par heure |
| Réinitialisation, changement de mot de passe | 5 par 10 min / 5 par minute |
| Génération IA de séquence | 10 par minute et 100 par jour, par utilisateur |
| Autres routes `/api/auth/*` | 100 par minute |

Si Redis est injoignable, les actions limitées sont refusées (la session et la déconnexion continuent de fonctionner). Le mot de passe Redis n'apparaît pas dans les arguments du processus : il est écrit dans un fichier de configuration créé au démarrage du conteneur.

---

## 7. Accès Gmail (lecture seule)

- Démarrage : `GET /auth/gmail` (session requise) ; retour : `GET /auth/gmail/callback`.
- Scopes : `openid email profile https://www.googleapis.com/auth/gmail.readonly`.
- URI de redirection à déclarer : `http://localhost:3000/auth/gmail/callback` (en local).
- Jetons d'accès et de rafraîchissement chiffrés en AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) dans `mail_accounts`.
- Lecture : `GET /api/mail/accounts` et `GET /api/mail/messages`, toujours filtrés sur l'utilisateur connecté.
- Les scopes Gmail sont « restreints » chez Google : une mise en production demande la vérification de l'application.

---

## 8. Données et droits en base

| Table | Contenu |
| --- | --- |
| `users` | Identité, e-mail vérifié, plan, avatar |
| `auth_sessions`, `auth_accounts`, `auth_verifications` | Tables de Better Auth |
| `mail_accounts` | Boîtes Gmail connectées, jetons chiffrés |
| `prospects` | Prospects de l'utilisateur |
| `user_profiles` | Réponses du questionnaire d'arrivée |
| `user_api_keys` | Clés API chiffrées côté serveur (AES-256-GCM, `API_KEY_ENCRYPTION_KEY`) ; seuls les 4 derniers caractères sont renvoyés |

- Rôle `lc_auth` : utilisé seulement par Better Auth et `getCurrentUser`.
- Rôle `lc_app` : données utilisateur, toujours via `withUser(userId, …)`, qui pose `app.user_id` pour la sécurité au niveau des lignes (RLS forcée).
- Une règle ESLint interdit `getDatabase`, `getAuthDatabase` et `set_config` hors des fichiers prévus (`database.server.ts`, `with-user.server.ts`, `better-auth.server.ts`, `session.server.ts`, tests `.itest.ts`).

---

## 9. Variables d'environnement

Créées par `npm run env:setup` si elles manquent ; ne jamais les afficher ni les commiter.

| Variable | Rôle |
| --- | --- |
| `APP_URL` | Origine de l'application (HTTPS obligatoire en production) |
| `BETTER_AUTH_SECRET` | Secret de Better Auth |
| `DATABASE_URL`, `AUTH_DATABASE_URL` | Connexions `lc_app` et `lc_auth` |
| `REDIS_URL` | Limites d'essais |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Envoi des e-mails (Mailpit en local) |
| `TOKEN_ENCRYPTION_KEY`, `API_KEY_ENCRYPTION_KEY` | Chiffrement des jetons Gmail et des clés API |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Connexion Google et Gmail (facultatif) |

---

## 10. Journaux et erreurs

- Les erreurs internes sont journalisées en français sous la forme `[serveur] erreur interne : <type> <code>`, sans message d'origine en production.
- Les e-mails sortants n'acceptent qu'une adresse simple (liste blanche de caractères, 254 caractères au plus).
- La page d'erreur 500 est en français ; toutes les réponses, erreurs comprises, portent les en-têtes de sécurité.

---

## 11. Reste à faire

- Microsoft, LinkedIn, Apple, IMAP : non commencés.
- Révocation de l'accès Gmail depuis les paramètres et renouvellement automatique du jeton : à tester.
- Envoi d'e-mails depuis Gmail : non commencé (lecture seule aujourd'hui).
