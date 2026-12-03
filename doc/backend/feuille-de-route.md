# Feuille de route du backend

Ce document dit où en est LeadCortex, ce qu'il reste à construire, et ce qu'il faut faire avant la mise en ligne. Le « backend » est la partie qui tourne sur le serveur : base de données, connexion, règles d'accès.

Aucun système n'est sûr à 100 %. Les protections ci-dessous réduisent les risques, elles ne les suppriment pas.

## 1. Ce qui est fait

- **Base de données dans Docker**, sans Supabase, avec des rôles aux droits limités et la RLS (la base ne montre à un utilisateur que ses propres lignes).
- **Connexion avec Better Auth** : inscription, confirmation de l'e-mail, connexion, mot de passe oublié, bouton Google, limites d'essais.
- **Questionnaire d'arrivée enregistré**, clés API saisies à cette étape chiffrées dans la base.
- **Application en conteneur**, accessible seulement depuis votre PC.
- **Prospects branchés sur le serveur** : liste, fiche, création, édition, corbeille (restaurer, effacer), favoris, étapes en lot, prochaine relance, journal (notes, appels, emails, rendez-vous, tâches), import et export CSV. Migrations 0010 et 0011.
- **API Entreprises côté serveur** : elle existe, les écrans ne sont pas branchés.

### L'essayer

Docker Desktop ouvert, dans le dossier du projet :

```powershell
npm run db:up
npm run db:migrate
npm run dev
```

1. Ouvrez `http://localhost:3000/signup` (gardez `localhost`) et créez un compte.
2. Lisez l'e-mail de confirmation sur `http://127.0.0.1:8025` (Mailpit, fausse boîte e-mail).
3. Connectez-vous, répondez au questionnaire, arrivez sur l'accueil.

`npm run test:db` vérifie le cloisonnement. `npm run app:up` lance l'application dans Docker (arrêtez `npm run dev` avant). Détails : [guide-docker.md](guide-docker.md).

### Non vérifié

- La connexion Google avec un vrai compte Google.
- Tout déploiement en production (aucun serveur en ligne).
- Les tests n'ont pas été relancés pour écrire ce document.

### Limites à connaître

- La RLS ne résiste pas à une injection SQL sur la connexion de l'application.
- **Les écrans gardent leurs données dans le navigateur** (`frontend/lib/state/store.tsx`, `localStorage`). Ce sont en partie des exemples. Elles ne sont ni sauvegardées ni partagées entre appareils.

## 2. Ce qu'il reste à construire, dans l'ordre

Les noms de tables sont des propositions, déduites des écrans. Pour chaque domaine : RLS, validation des entrées côté serveur, et un test « un autre utilisateur ne voit rien ».

| N° | Domaine | Tables | Risques principaux | Dépend de |
| --- | --- | --- | --- | --- |
| 1 | **Brancher les écrans Prospects** | `prospects` (existe) | Ancienne donnée du navigateur mélangée à la vraie ; données non effacées à la déconnexion ; liens ou notes piégés affichés | rien : l'API existe |
| 2 | Entreprises, listes, favoris | `companies`, `lists`, `list_members` | Lier une ligne appartenant à un autre ; import CSV trop gros ou avec formules piégées à l'export | 1 |
| 3 | Opportunités, tâches, réunions, appels | `deals`, `tasks`, `meetings`, `calls` | Identifiant d'un autre ; notes personnelles ; enregistrements d'appels (consentement) | 1, 2 |
| 4 | Clés API des Paramètres et IA (Leadex IA) | `user_api_keys` (existe), `ai_conversations`, `ai_messages`, `prompts` | Vol de clés, facture IA qui explose, texte piégé qui détourne l'IA, fichiers joints dangereux | rien de bloquant |
| 5 | E-mails et conversations | `mail_accounts` (existe), `emails`, `labels`, `conversations`, `messages` | Vol des jetons Gmail, HTML piégé dans un e-mail, envoi par erreur | 1 |
| 6 | Séquences et workflows | `sequences`, `sequence_steps`, `enrollments`, `workflows`, `workflow_runs`, `suppression_list` | Envoi massif ou en double, non-respect du désabonnement, appels vers votre réseau interne | 1, 5, tâches de fond (Redis) |
| 7 | Enrichissement et crédits | `providers`, `enrichment_jobs`, `credit_ledger` | Crédits dépensés deux fois, solde modifié depuis le navigateur, clés des fournisseurs | 1, 2, 4, tâches de fond |
| 8 | Formulaires et visiteurs | `forms`, `form_submissions`, `visits` | **Ouvert au public** : robots, spam, code injecté, collecte sans consentement | 1 |
| 9 | Paiement et abonnements | `subscriptions`, `invoices`, `payment_events` | Prix modifié par le client, faux message du prestataire ; ne jamais stocker de numéro de carte | HTTPS, 7 |
| 10 | Notifications, statistiques, réglages | `notifications`, `activity`, `user_settings` | Statistiques qui mélangent les utilisateurs | les domaines mesurés |
| 11 | Academy | à étudier (un dossier `backend/academy` existe) | Récompenses trichées ; second serveur à protéger (non examiné) | connexion commune |

**Commencez par le n° 1** : le travail serveur est fait. Il reste à lire et écrire via l'API à la place du `store`, avec les états chargement, erreur et liste vide, et la pagination (100 lignes au plus).

Les équipes (plusieurs utilisateurs partageant des données) ne sont pas prévues. Si vous en voulez, décidez-le tôt : cela change les règles RLS.

## 3. Avant la mise en ligne

### Réseau et serveur

- [ ] HTTPS avec un nom de domaine, `APP_URL` en `https://`.
- [ ] Proxy inverse (le serveur placé devant l'application). Mettre `TRUSTED_PROXY=true` seulement s'il est unique et qu'on ne peut pas le contourner.
- [ ] Retirer `DATABASE_SSL=disable` et `APP_LOCAL_HTTP=true`.
- [ ] Base et Redis non joignables depuis Internet, pare-feu actif.
- [ ] Remplacer Mailpit par un vrai service d'envoi. **Le code ne gère pas encore l'identifiant et le mot de passe SMTP**, et n'impose TLS que sur le port 465 : à ajouter.
- [ ] Configurer SPF, DKIM et DMARC (pour que vos e-mails soient acceptés).

### Données et secrets

- [ ] Sauvegardes automatiques, chiffrées, gardées hors du serveur.
- [ ] **Essai de restauration réussi** (guide Docker, partie 7).
- [ ] Copie de `API_KEY_ENCRYPTION_KEY` et `TOKEN_ENCRYPTION_KEY` en lieu sûr, séparée des sauvegardes. Sans elles, les clés et jetons chiffrés sont illisibles.
- [ ] Procédure de renouvellement des clés et secrets (aucune n'est écrite ; changer une clé de chiffrement demande de rechiffrer ou ressaisir les données).
- [ ] Secrets de production différents de ceux du PC, dans un coffre de secrets ou fournis par l'hébergeur.

### Application

- [ ] Figer les images Docker sur une version précise (empreinte `@sha256`), et prévoir leurs mises à jour.
- [ ] Mettre en cache les fichiers statiques, jamais les pages personnelles.
- [ ] Ajouter `script-src` à la CSP (la règle qui limite les scripts exécutés ; elle ne le fait pas encore).
- [ ] Surveillance : disponibilité, erreurs, espace disque, alertes, sans données personnelles dans les journaux.
- [ ] Remplacer les images temporaires de `public/images/site/`.
- [ ] Faire une revue de sécurité de l'ensemble.

### Légal et RGPD

- [ ] Suppression de compte et de ses données.
- [ ] Export de ses données.
- [ ] Mentions légales, conditions d'utilisation, politique de confidentialité, durées de conservation.
- [ ] Consentement pour le suivi des visiteurs, droit d'opposition des prospects, désabonnement dans les e-mails.
- [ ] Contrats avec les prestataires qui traitent des données (hébergeur, e-mail, IA, enrichissement).

## 4. Ce qui vous attend, vous

- [ ] **Renouveler le secret du client Google** (console Google Cloud), puis mettre à jour `GOOGLE_CLIENT_SECRET` dans `.env`. Il a été affiché par accident pendant une séance de travail.
- [ ] **Renouveler `TOKEN_ENCRYPTION_KEY`** (affichée elle aussi) : 64 caractères hexadécimaux. Les boîtes Gmail déjà connectées devront être reconnectées. Demandez de l'aide pour le faire sans afficher la valeur.
- [ ] Ajouter dans Google Cloud l'adresse de retour `http://localhost:3000/api/auth/callback/google`, puis tester la connexion Google.
- [ ] Supprimer le projet Supabase s'il ne sert plus, **puis** le fichier `.env.sauvegarde.local`.

### Un écran qui promet trop

Dans les Paramètres, le panneau des clés API (`ApiKeysPanel`) affirme que les clés « restent chiffrées » et propose de les mettre en pause. En réalité, ces clés sont **enregistrées en clair dans le navigateur** (`localStorage`). La « pause » n'est qu'une marque dans le navigateur, sans effet contrôlé par le serveur. Ce sont d'autres clés que celles du questionnaire d'arrivée, chiffrées en base.

D'ici le domaine n° 4 : n'y mettez pas de clé importante, et corrigez le texte de ce panneau avant toute mise en ligne.
