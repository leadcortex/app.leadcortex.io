# Mettre LeadCortex en ligne gratuitement (version de test)

Deux services gratuits, **sans carte bancaire** :

- **Neon** (neon.tech) : la base de données Postgres en ligne. Offre gratuite permanente.
- **Render** (render.com) : le serveur qui fait tourner le site. Offre gratuite « Free ».

Limite de l'offre gratuite de Render : si personne n'ouvre le site pendant 15 minutes, il se met en veille. La visite suivante prend alors environ 1 minute à charger. Pour des tests, ça ne pose aucun problème. Pour vendre, il faudra passer à une offre payante (environ 7 $ par mois) : on en reparlera au lancement.

Pourquoi pas Vercel tout de suite ? Son offre gratuite interdit l'usage commercial, et LeadCortex demanderait une adaptation du code pour y tourner. Render fait tourner le projet tel qu'il est.

Les interfaces de Neon et de Render sont en anglais : les noms des boutons sont donnés tels qu'ils apparaissent, avec leur traduction.

---

## Étape 1 · Créer la base de données sur Neon (5 min)

1. Va sur **neon.tech** et clique sur **Sign up** (s'inscrire), puis **Continue with GitHub** (continuer avec GitHub).
2. Crée un projet : nom `leadcortex`, région **Europe (Frankfurt)**, version de Postgres proposée par défaut.
3. Sur le tableau de bord, clique sur **Connect** (se connecter). Copie l'adresse qui commence par `postgresql://…`. On l'appelle **ADRESSE_BASE** ci-dessous.
   - Si une case **Connection pooling** est proposée, **décoche-la** : on veut l'adresse directe (sans `-pooler` dans le nom).

## Étape 2 · Générer des secrets neufs (2 min)

Ne réutilise **jamais** les secrets de ton PC. Dans un terminal, lance cette commande **trois fois** et garde les trois résultats :

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- résultat 1 → `SESSION_SECRET`
- résultat 2 → `TOKEN_ENCRYPTION_KEY`
- résultat 3 → `API_KEYS_ENCRYPTION_KEY`

Garde-les aussi dans un gestionnaire de mots de passe. Si tu perds `TOKEN_ENCRYPTION_KEY` ou `API_KEYS_ENCRYPTION_KEY`, les connexions Gmail et les clés IA enregistrées deviennent illisibles.

## Étape 3 · Créer le site sur Render (10 min)

1. Va sur **render.com**, clique sur **Get Started** (commencer), puis **GitHub** pour te connecter avec ton compte GitHub.
2. Clique sur **New +** (nouveau), puis **Web Service**.
3. Choisis **Git Provider**, puis le dépôt `leadcortex/app.leadcortex.io`. Si le dépôt n'apparaît pas, clique sur **Configure account** et donne l'accès à ce dépôt.
4. Remplis le formulaire :
   - **Name** (nom) : `leadcortex`
   - **Region** (région) : **Frankfurt (EU Central)**
   - **Branch** (branche) : `main`
   - **Runtime** : **Node**
   - **Build Command** (commande de construction) :
     ```
     npm ci --include=dev && npm run build && npm run db:migrate
     ```
   - **Start Command** (commande de démarrage) :
     ```
     npm start
     ```
   - **Instance Type** (type d'instance) : **Free** (gratuit)
5. Section **Environment Variables** (variables d'environnement), clique sur **Add from .env** et colle ceci en remplaçant les valeurs entre `< >`. Laisse `APP_URL` et les deux adresses Google vides pour l'instant : on les remplit à l'étape 4.

```
NODE_ENV=production
NODE_VERSION=22
DATABASE_URL=<ADRESSE_BASE>
SESSION_SECRET=<résultat 1>
TOKEN_ENCRYPTION_KEY=<résultat 2>
API_KEYS_ENCRYPTION_KEY=<résultat 3>
GOOGLE_CLIENT_ID=<le même que dans ton .env>
GOOGLE_CLIENT_SECRET=<le même que dans ton .env>
APP_URL=
GOOGLE_REDIRECT_URI=
GOOGLE_GMAIL_REDIRECT_URI=
```

6. Clique sur **Deploy Web Service** (déployer). La première construction prend environ 5 minutes.

Ne mets **pas** `BETTER_AUTH_ENABLED` : la connexion se fait par Google pour le MVP.

## Étape 4 · Compléter avec l'adresse du site (3 min)

1. En haut de la page du service, Render affiche l'adresse du site, par exemple `https://leadcortex.onrender.com`. On l'appelle **ADRESSE** ci-dessous.
2. Onglet **Environment** (environnement), complète :
   - `APP_URL` = `<ADRESSE>`
   - `GOOGLE_REDIRECT_URI` = `<ADRESSE>/auth/google/callback`
   - `GOOGLE_GMAIL_REDIRECT_URI` = `<ADRESSE>/auth/gmail/callback`
3. Clique sur **Save, rebuild, and deploy** (enregistrer, reconstruire et déployer).

## Étape 5 · Autoriser l'adresse chez Google (3 min)

1. Va sur **console.cloud.google.com**, dans ton projet, puis **API et services**, puis **Identifiants**.
2. Ouvre ton **ID client OAuth** (type « Application Web »).
3. Dans **URI de redirection autorisés**, ajoute :
   - `<ADRESSE>/auth/google/callback`
   - `<ADRESSE>/auth/gmail/callback`
4. Dans **Origines JavaScript autorisées**, ajoute `<ADRESSE>`.
5. Clique sur **Enregistrer**. Google peut mettre quelques minutes à appliquer le changement.

Garde les adresses `localhost` déjà présentes : elles servent pour ton PC.

## Étape 6 · Vérifier (2 min)

1. Sur Render, onglet **Events** (événements) : le dernier déploiement doit afficher **Deploy live** (en ligne).
2. Ouvre l'ADRESSE : la page d'accueil s'affiche (jusqu'à 1 minute d'attente si le site était en veille).
3. Clique sur **Connexion**, connecte-toi avec Google : tu arrives sur l'onboarding ou dans l'app.

Si une étape échoue, copie le message d'erreur de l'onglet **Logs** (journal) ou fais une capture d'écran, et envoie-la-moi.

---

## Ensuite

- Chaque fusion sur `main` met le site à jour automatiquement, et la base est mise à jour pendant la construction.
- Le domaine `app.leadcortex.io` sera branché au lancement (Settings → **Custom Domains**). Il faudra alors refaire les étapes 4 et 5 avec la nouvelle adresse.
- La génération IA de séquences fonctionne déjà, en version locale de secours. La vraie clé IA sera ajoutée dans une prochaine étape du plan.
