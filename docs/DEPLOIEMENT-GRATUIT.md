# Mettre LeadCortex en ligne gratuitement

## Tu as déjà un site sur Render et une base Neon ? (cas actuel)

Il n'y a rien à refaire. Le code se débrouille avec ce qui est déjà en place :

- **Base de données** : pendant la construction, `npm run db:migrate` crée tout seul les rôles de sécurité (`lc_app`, `lc_auth`) avec ta `DATABASE_URL` actuelle. Si la base contient encore l'ancienne version, il la vide d'abord.
- **Secrets** : tes variables actuelles `SESSION_SECRET` et `API_KEYS_ENCRYPTION_KEY` sont reprises.
- **Redis** : facultatif. Sans lui, les limites anti-abus sont gardées en mémoire.
- **E-mails** : facultatifs. Sans eux, l'inscription par e-mail ne peut pas être confirmée, mais la connexion Google marche.

**Seule étape nouvelle :** dans Google Cloud, **API et services → Identifiants →** ton ID client OAuth → **URI de redirection autorisés**, ajoute `<ADRESSE>/api/auth/callback/google` (par exemple `https://leadcortex.onrender.com/api/auth/callback/google`), puis clique sur **Enregistrer**.

Plus tard, pour activer les e-mails et Redis, voir les étapes 2, 3 et 5 ci-dessous (variables `SMTP_*` et `REDIS_URL`).

---

## Installation complète (nouvelle installation)

Quatre services gratuits, **sans carte bancaire**. Tu peux te connecter à chacun avec ton compte GitHub (ou Google pour Brevo) :

| Service | Rôle | Offre gratuite |
|---|---|---|
| **Neon** (neon.tech) | la base de données Postgres | permanente |
| **Upstash** (upstash.com) | Redis : sessions de connexion et quotas | 500 000 commandes par mois |
| **Brevo** (brevo.com) | envoi des e-mails (confirmation d'adresse, mot de passe oublié) | 300 e-mails par jour |
| **Render** (render.com) | le serveur qui fait tourner le site | « Free » |

Limite de Render en gratuit : après 15 minutes sans visite, le site se met en veille, et la visite suivante prend environ 1 minute. Pour vendre, il faudra une offre payante (environ 7 $ par mois) : on en reparlera au lancement.

Les interfaces sont en anglais : les noms des boutons sont donnés tels qu'ils apparaissent, avec leur traduction.

Garde un fichier texte ouvert sur ton PC (pas dans le dossier du projet) pour noter les valeurs au fur et à mesure. **Ne les envoie jamais dans le chat.**

---

## Étape 1 · Base de données Neon (10 min)

1. Sur **neon.tech**, crée un projet (**New Project**) nommé `leadcortex` avec la région **AWS Europe Central 1 (Frankfurt)**. Si tu as déjà un projet aux États-Unis, crée-en un nouveau en Europe : c'est mieux pour le RGPD.
2. Clique sur **Connect**. **Désactive « Pooling de connexions »** (le mot `-pooler` doit disparaître de l'adresse), clique sur **Afficher le mot de passe**, puis copie l'adresse complète. C'est l'**ADRESSE_PROPRIÉTAIRE**.
3. Sur ton PC, dans le terminal, dans le dossier du projet (après avoir récupéré le dernier code), lance :

   **PowerShell :**
   ```
   $env:NEON_OWNER_URL="<ADRESSE_PROPRIÉTAIRE>"; node scripts/setup-neon.mjs --reset
   ```

   Le script vide la base, crée les trois rôles de sécurité de ton projet (`lc_owner`, `lc_auth`, `lc_app`) et affiche trois lignes : `DATABASE_URL=…`, `AUTH_DATABASE_URL=…` et `MIGRATION_DATABASE_URL=…`. Copie-les dans ton fichier texte.

## Étape 2 · Redis sur Upstash (3 min)

1. Sur **upstash.com**, clique sur **Login**, puis **Continue with GitHub**.
2. Clique sur **Create Database** (créer une base) : nom `leadcortex`, type **Regional**, région **eu-central-1 (Frankfurt)**, offre **Free**.
3. Dans la page de la base, section **Connect**, onglet **TCP** (ou **ioredis**), copie l'adresse qui commence par `rediss://`. C'est le `REDIS_URL`.

## Étape 3 · E-mails avec Brevo (10 min)

1. Sur **brevo.com**, crée un compte gratuit.
2. Ajoute ton adresse comme expéditeur : menu **Senders, Domains & Dedicated IPs** (expéditeurs) → **Senders** → **Add a sender**. Mets ton adresse Gmail, puis valide le lien reçu par e-mail.
3. Va dans **SMTP & API** → onglet **SMTP**. Clique sur **Generate a new SMTP key** (générer une clé SMTP). Note :
   - **SMTP server** : `smtp-relay.brevo.com`
   - **Port** : `587`
   - **Login** : un identifiant qui ressemble à `xxxx@smtp-brevo.com`
   - **SMTP key** : la clé que tu viens de générer

## Étape 4 · Générer les secrets (2 min)

Dans le terminal, lance cette commande **trois fois** et garde les trois résultats :

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- résultat 1 → `BETTER_AUTH_SECRET`
- résultat 2 → `TOKEN_ENCRYPTION_KEY`
- résultat 3 → `API_KEY_ENCRYPTION_KEY`

Si tu perds `TOKEN_ENCRYPTION_KEY` ou `API_KEY_ENCRYPTION_KEY`, les connexions Gmail et les clés IA enregistrées deviennent illisibles. Garde-les dans un gestionnaire de mots de passe.

## Étape 5 · Render (10 min)

Si tu as déjà le service `leadcortex` sur Render, garde-le et modifie-le. Sinon, crée-le : **New +** → **Web Service** → dépôt `leadcortex/app.leadcortex.io`, région **Frankfurt**, offre **Free**.

1. Onglet **Settings** (réglages) :
   - **Build Command** (commande de construction) :
     ```
     npm ci --include=dev && npm run build && npm run db:migrate
     ```
   - **Start Command** (commande de démarrage) :
     ```
     npm start
     ```
2. Onglet **Environment** (environnement). **Supprime les anciennes variables**, puis clique sur **Add from .env** et colle ceci en remplaçant les valeurs entre `< >`. `<ADRESSE>` est l'adresse de ton site Render, par exemple `https://leadcortex.onrender.com`, sans `/` à la fin.

```
NODE_ENV=production
NODE_VERSION=22
APP_URL=<ADRESSE>
TRUSTED_PROXY=true
DATABASE_URL=<ligne DATABASE_URL de l'étape 1>
AUTH_DATABASE_URL=<ligne AUTH_DATABASE_URL de l'étape 1>
MIGRATION_DATABASE_URL=<ligne MIGRATION_DATABASE_URL de l'étape 1>
MIGRATION_ALLOW_REMOTE=true
REDIS_URL=<adresse rediss:// de l'étape 2>
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=<Login Brevo>
SMTP_PASS=<SMTP key Brevo>
SMTP_FROM=LeadCortex <ton adresse Gmail validée chez Brevo>
BETTER_AUTH_SECRET=<résultat 1>
TOKEN_ENCRYPTION_KEY=<résultat 2>
API_KEY_ENCRYPTION_KEY=<résultat 3>
GOOGLE_CLIENT_ID=<ton nouveau client Google>
GOOGLE_CLIENT_SECRET=<ton nouveau client Google>
GOOGLE_GMAIL_REDIRECT_URI=<ADRESSE>/auth/gmail/callback
```

Pour `SMTP_FROM`, écris par exemple : `LeadCortex <ton.adresse@gmail.com>`.

3. Clique sur **Save, rebuild, and deploy** (enregistrer, reconstruire et déployer).

## Étape 6 · Google Cloud (3 min)

Ta version utilise une nouvelle adresse de retour pour la connexion Google. Dans **console.cloud.google.com** → **API et services** → **Identifiants** → ton **ID client OAuth** :

1. **URI de redirection autorisés** :
   - `<ADRESSE>/api/auth/callback/google` (connexion)
   - `<ADRESSE>/auth/gmail/callback` (boîte Gmail)
   - et pour ton PC : `http://localhost:3000/api/auth/callback/google` et `http://localhost:3000/auth/gmail/callback`
2. **Origines JavaScript autorisées** : `<ADRESSE>` et `http://localhost:3000`.
3. Clique sur **Enregistrer**. Google peut mettre quelques minutes à appliquer le changement.

## Étape 7 · Vérifier (5 min)

1. Sur Render, onglet **Events** : attends **Deploy live** (en ligne).
2. Ouvre l'ADRESSE : la page d'accueil s'affiche, avec son style.
3. **Inscription par e-mail** : crée un compte. Tu dois recevoir l'e-mail de confirmation (regarde aussi dans les spams).
4. **Connexion Google** : déconnecte-toi, puis connecte-toi avec Google.

Si une étape échoue, envoie-moi une capture de l'onglet **Logs** de Render (en cachant les mots de passe s'il y en a).

---

## Ensuite

- Chaque fusion sur `main` met le site à jour, et la base se met à jour pendant la construction (`npm run db:migrate`).
- Le domaine `app.leadcortex.io` sera branché au lancement (Settings → **Custom Domains**). Il faudra alors remplacer `<ADRESSE>` partout (Render et Google).
- Relancer `scripts/setup-neon.mjs` change les mots de passe des rôles : recopie alors les trois adresses dans Render. Sans `--reset`, les données sont gardées.
