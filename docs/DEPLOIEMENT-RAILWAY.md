# Mettre LeadCortex en ligne sur Railway (version de test)

> ⚠️ Ce guide date de l'ancienne version. La version actuelle demande aussi Redis, SMTP et les rôles Postgres : suis [DEPLOIEMENT-GRATUIT.md](./DEPLOIEMENT-GRATUIT.md) et adapte-le à Railway.
>
> Pas de carte bancaire ? Suis plutôt [DEPLOIEMENT-GRATUIT.md](./DEPLOIEMENT-GRATUIT.md) (Neon + Render, gratuits). Ce guide-ci sert pour plus tard, si on passe sur Railway.

But : faire tourner LeadCortex sur un serveur allumé en permanence, avec une adresse Railway que toi seul connais. Le nom de domaine `app.leadcortex.io` sera branché plus tard, au lancement.

L'interface de Railway est en anglais : les noms des boutons sont donnés tels qu'ils apparaissent, avec leur traduction.

Le dépôt contient déjà tout ce qu'il faut :

- `railway.json` : construction (`npm run build`), migrations de la base avant chaque mise à jour (`npm run db:migrate`), démarrage (`npm start`).
- `scripts/serve.mjs` : le serveur de production.

---

## Étape 1 · Créer le compte (5 min)

1. Va sur **railway.com**, clique sur **Login** (se connecter), puis **Continue with GitHub** (continuer avec GitHub).
2. Autorise Railway à accéder à ton compte GitHub.
3. Choisis l'offre **Hobby** (environ 5 $ par mois, carte bancaire demandée).

## Étape 2 · Créer le projet et la base de données (5 min)

1. Clique sur **New Project** (nouveau projet), puis **Deploy from GitHub repo** (déployer depuis un dépôt GitHub).
2. Choisis `leadcortex/app.leadcortex.io`. Si le dépôt n'apparaît pas, clique sur **Configure GitHub App** et donne l'accès à ce dépôt.
3. Railway lance une première construction. **Elle va échouer, c'est normal** : les secrets ne sont pas encore là.
4. Dans le projet, clique sur **Create** (ou **+ New**), puis **Database**, puis **Add PostgreSQL**. Railway crée une base Postgres à côté de l'app.

## Étape 3 · Donner une adresse à l'app (1 min)

1. Clique sur le service de l'app (le carré `app.leadcortex.io`), onglet **Settings** (réglages).
2. Section **Networking** (réseau), clique sur **Generate Domain** (générer une adresse).
3. Note l'adresse obtenue, par exemple `https://leadcortex-production.up.railway.app`. On l'appelle **ADRESSE** ci-dessous.

## Étape 4 · Générer des secrets neufs (2 min)

Ne réutilise **jamais** les secrets de ton PC. Dans un terminal, lance cette commande **trois fois** et garde les trois résultats :

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- résultat 1 → `SESSION_SECRET`
- résultat 2 → `TOKEN_ENCRYPTION_KEY`
- résultat 3 → `API_KEYS_ENCRYPTION_KEY`

Garde-les aussi dans un gestionnaire de mots de passe. Si tu perds `TOKEN_ENCRYPTION_KEY` ou `API_KEYS_ENCRYPTION_KEY`, les connexions Gmail et les clés IA enregistrées deviennent illisibles.

## Étape 5 · Ajouter les variables (5 min)

Service de l'app → onglet **Variables** → **Raw Editor** (éditeur brut). Colle ceci en remplaçant les valeurs entre `< >` :

```
NODE_ENV=production
APP_URL=<ADRESSE>
DATABASE_URL=${{Postgres.DATABASE_URL}}
SESSION_SECRET=<résultat 1>
TOKEN_ENCRYPTION_KEY=<résultat 2>
API_KEYS_ENCRYPTION_KEY=<résultat 3>
GOOGLE_CLIENT_ID=<le même que dans ton .env>
GOOGLE_CLIENT_SECRET=<le même que dans ton .env>
GOOGLE_REDIRECT_URI=<ADRESSE>/auth/google/callback
GOOGLE_GMAIL_REDIRECT_URI=<ADRESSE>/auth/gmail/callback
```

`${{Postgres.DATABASE_URL}}` s'écrit tel quel : Railway le remplace tout seul par l'adresse de la base.

Clique sur **Update Variables** (mettre à jour), puis sur **Deploy** (déployer) si Railway le propose.

Ne mets **pas** `BETTER_AUTH_ENABLED` : la connexion se fait par Google pour le MVP.

## Étape 6 · Autoriser l'adresse chez Google (3 min)

1. Va sur **console.cloud.google.com**, dans ton projet, puis **API et services**, puis **Identifiants**.
2. Ouvre ton **ID client OAuth** (type « Application Web »).
3. Dans **URI de redirection autorisés**, ajoute :
   - `<ADRESSE>/auth/google/callback`
   - `<ADRESSE>/auth/gmail/callback`
4. Dans **Origines JavaScript autorisées**, ajoute `<ADRESSE>`.
5. Clique sur **Enregistrer**. Google peut mettre quelques minutes à appliquer le changement.

Garde les adresses `localhost` déjà présentes : elles servent pour ton PC.

## Étape 7 · Vérifier (2 min)

1. Dans Railway, onglet **Deployments** (déploiements) : le dernier doit être vert (**Active** ou **Success**).
2. Ouvre l'ADRESSE : la page d'accueil s'affiche.
3. Clique sur **Connexion**, connecte-toi avec Google : tu arrives sur l'onboarding ou dans l'app.

Si une étape échoue, copie le message d'erreur des **Deploy Logs** (journal de déploiement) ou fais une capture d'écran, et envoie-la-moi.

---

## Ensuite

- Chaque fusion sur `main` met le site à jour automatiquement.
- Le domaine `app.leadcortex.io` sera branché au lancement (Settings → Networking → **Custom Domain**). Il faudra alors refaire les étapes 5 et 6 avec la nouvelle adresse.
- La génération IA de séquences fonctionne déjà, en version locale de secours. La vraie clé IA sera ajoutée dans une prochaine étape du plan.
