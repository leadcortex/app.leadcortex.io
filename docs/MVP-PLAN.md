# LeadCortex : fiche des priorités MVP

Objectif : **LeadCortex en ligne et en vente avant le 31 janvier 2027**, avec un premier euro encaissé.
Rédigé le 30 novembre 2026, à partir du code de `main` (commit `b2d4a2f`) et des PR ouvertes #1 à #9.

Règles du MVP :

- On ne supprime rien. Ce qui n'est pas dans le MVP est mis en pause derrière un interrupteur (feature flag) et listé dans la cartographie ci‑dessous, pour pouvoir le rallumer en V1.
- On ne touche pas au visuel des pages gardées. On change seulement leur fonctionnement.
- On ne vend que ce qui marche vraiment. Tout ce qui est annoncé (page tarifs, page d'accueil) doit exister le jour du lancement, sinon c'est marqué « Bientôt ».

---

## 1. La promesse qu'on vend

> **« Ajoutez vos prospects, l'IA écrit votre séquence de prospection, LeadCortex l'envoie depuis votre Gmail et s'arrête dès qu'on vous répond. »**

C'est la seule boucle qui donne une valeur concrète tout de suite (des rendez‑vous), et c'est celle dont le code est déjà le plus avancé : CRM, génération IA de séquences et connexion Gmail existent déjà.

Le parcours client complet, de A à Z :

1. Il arrive sur la page d'accueil, regarde les tarifs.
2. Il crée son compte avec Google.
3. Il remplit l'onboarding (son profil de prospection).
4. Il ajoute ses prospects : à la main ou par import CSV.
5. Il génère une séquence avec l'IA et la retouche.
6. Il connecte son Gmail et lance la séquence sur ses prospects.
7. LeadCortex envoie les emails au bon moment, crée les tâches LinkedIn/appel, et arrête la séquence quand le prospect répond.
8. À la fin de l'essai gratuit, il paie par carte (Stripe) pour continuer.

---

## 2. État réel aujourd'hui

| Brique | État | Ce qu'il manque pour le MVP |
|---|---|---|
| Build de production | ❌ cassé sur Linux | PR #3 le répare |
| Tests | ❌ 8 en échec | PR #6 les répare |
| Sécurité des dépendances | ❌ 6 failles critiques | PR #4 |
| Connexion Google | ✅ fonctionne (sessions serveur) | Rien. L'email + mot de passe (Better Auth) reste désactivé pour le MVP |
| Prospects, entreprises, deals, tâches, séquences | ⚠️ stockés seulement dans le navigateur | PR #5 les enregistre en base |
| Paramètres, clés API, préférences | ⚠️ factices ou dans le navigateur | PR #9 |
| Suppression de compte, déconnexion | ⚠️ factices | PR #7 |
| Génération IA de séquences | ✅ vraie, mais sans protection et via la passerelle Lovable | PR #2 protège. Il faut brancher **notre propre** clé IA |
| Lecture Gmail | ✅ vraie (lecture seule) | Rien |
| **Envoi d'emails** | ❌ n'existe pas | **À construire** (cœur du produit) |
| **Exécution des séquences** (envoi planifié, arrêt sur réponse) | ❌ n'existe pas | **À construire** |
| Import CSV de prospects | ❌ n'existe pas (export seulement) | À construire |
| **Paiement** | ❌ simulé (formulaire visuel, faux délai) | **Stripe à brancher** |
| Accès réservé aux abonnés | ❌ n'existe pas | À construire avec Stripe |
| Pages légales | ⚠️ champs « [À COMPLÉTER] » | Remplir avec ton statut (SIRET, adresse…) |
| Mise en ligne | ❌ aucun hébergement | Hébergeur + base + domaine + secrets |
| En‑têtes de sécurité, suivi d'erreurs, sauvegardes | ❌ absents | À ajouter |
| Assistant IA (chat) | ⚠️ simulé | Mis de côté (voir cartographie) |
| Enrichissement, appels, visiteurs, rendez‑vous, formulaires, conversations | ❌ données de démo | Mis de côté (voir cartographie) |

---

## 3. Les priorités, dans l'ordre

Estimations en jours de travail effectif avec l'aide de Claude. Les dates supposent environ 5 jours de travail par semaine.

### P0. Débloquer la base (semaine du 30 nov.) · 2 jours

1. Fusionner les PR dans cet ordre : **#3 → #6 → #4 → #2 → #5 → #7 → #9**. Chacune a été vérifiée dans son fil.
2. Poser une étiquette Git `pre-mvp-snapshot` sur `main` : une copie figée et complète du projet avant le tri.
3. Mettre en pause les modules hors MVP (section 5) avec le même mécanisme que l'Académie et les Workflows (#8).

### P0. Les démarches qui prennent du temps : à lancer **dès cette semaine** (en parallèle)

Ces étapes ne dépendent pas du code mais bloquent la vente si on les lance trop tard.

- **Statut légal** : il faut une structure pour encaisser (micro‑entreprise, gratuite sur le guichet unique de l'INPI, environ 1 à 3 semaines pour obtenir le SIRET). Stripe et les mentions légales en ont besoin.
- **Compte Stripe** : création et vérification d'identité (quelques jours).
- **Google Cloud, écran de consentement OAuth** : passer l'app « en production » et demander la validation de l'envoi Gmail (`gmail.send`). Sans validation, Google affiche un avertissement et limite l'app à 100 utilisateurs : c'est largement suffisant pour les premiers clients, donc **ça ne bloque pas le lancement**, mais il faut lancer la demande tôt.
  - À savoir : la lecture Gmail (`gmail.readonly`, déjà utilisée) est un accès « restreint » qui demande un audit de sécurité payant pour dépasser 100 utilisateurs. On garde ça pour la V1.
- **Nom de domaine** : `app.leadcortex.io` doit pointer vers l'hébergeur.

### P1. Mettre en ligne une première version (semaine du 7 déc.) · 3 jours

1. Hébergeur Node + Postgres managé (recommandation : **Railway**, tout au même endroit, simple à configurer ; alternative : Render + Neon).
2. Secrets de production (`SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `API_KEYS_ENCRYPTION_KEY`, Google OAuth…), migrations Drizzle appliquées.
3. Remplacer la passerelle IA Lovable par **notre propre clé** (Mistral ou Anthropic), avec les quotas de la PR #2.
4. Vérifier le parcours connexion → onboarding → prospects → génération de séquence sur la vraie URL.

Pourquoi si tôt : chaque bug de mise en ligne trouvé en décembre est un bug qui ne bloque pas le lancement en janvier.

### P1. Le cœur du produit : envoyer les séquences (14 → 27 déc.) · 7 à 9 jours

1. **Envoi Gmail** : ajouter le droit d'envoi à la connexion Gmail, fonction serveur d'envoi (variables `{{prenom}}`, `{{entreprise}}`, `{{signature}}` remplacées), limite d'envoi par jour et par compte pour protéger la réputation de l'utilisateur.
2. **Inscription de prospects dans une séquence** : depuis la fiche séquence et la liste des prospects (l'interface existe, il faut la brancher).
3. **Moteur d'exécution** : une table des envois prévus et une tâche planifiée (toutes les 5 minutes) qui envoie les étapes dues. Les étapes LinkedIn et appel créent une tâche dans la page Tâches.
4. **Arrêt sur réponse** : grâce à la lecture Gmail déjà en place, si le prospect répond, sa séquence s'arrête et son statut change.
5. **Désinscription** : lien ou mention de désinscription dans chaque email (obligation RGPD pour la prospection B2B).
6. **Import CSV** de prospects (prénom, nom, email, entreprise, poste).

### P1. Encaisser : Stripe (28 déc. → 3 janv.) · 3 à 4 jours

1. Produits et prix dans Stripe à partir de `pricing-strategy.ts` (mensuel et annuel).
2. Bouton de paiement → **Stripe Checkout** (page de paiement hébergée par Stripe : pas de données bancaires chez nous, conforme d'office).
3. Webhook Stripe → table `subscriptions` (plan, statut, date de fin).
4. **Essai gratuit de 7 jours** puis accès à `/app` réservé aux abonnés actifs. Les limites du plan (séquences actives, emails par mois, générations IA) sont vérifiées côté serveur.
5. Le panneau Facturation des paramètres ouvre le **portail client Stripe** (changer de carte, de plan, résilier, télécharger les factures).
6. Le design de la page de paiement actuelle reste en place : seul le bouton final change de comportement.

### P1. Rendre la vente honnête et légale (semaine du 4 janv.) · 2 jours

1. **Textes des tarifs** : garder la présentation, mais n'annoncer que ce qui existe. Le reste (WhatsApp/Instagram, enrichissement, workflows, signaux d'intention, API) passe en « Bientôt ».
2. **Pages légales** : remplir `legal-config.ts` (SIRET, adresse, hébergeur, médiateur de la consommation pour les CGV).
3. Bandeau cookies : vérifier qu'il ne bloque rien.

### P2. Solidité avant d'ouvrir (semaine du 4 janv.) · 2 jours

1. En‑têtes de sécurité (CSP, HSTS, X‑Frame‑Options…).
2. Suivi des erreurs en production (Sentry, offre gratuite).
3. Sauvegardes automatiques de la base (incluses chez l'hébergeur, à vérifier).
4. Limites de débit sur Redis si l'app tourne sur plusieurs instances (sinon on garde la mémoire).
5. Un test de bout en bout du parcours complet, avec un vrai paiement de 1 € remboursé.

### P2. Bêta puis lancement (11 → 31 janv.)

1. **Bêta fermée (semaine du 11 janv.)** : 5 à 10 personnes de ton entourage pro ou de LinkedIn, gratuitement, contre leurs retours. On corrige seulement ce qui bloque.
2. **Lancement (à partir du 18 janv.)** : ouverture des inscriptions payantes.
3. **Trouver les premiers clients avec LeadCortex lui‑même** : prospecter des freelances, agences et indépendants qui vendent en B2B, avec tes propres séquences. C'est aussi la meilleure démo.

### Option : encaisser le premier euro dès décembre

Dès que le SIRET et Stripe sont prêts, on peut ouvrir une **offre fondateur en prévente** : un lien de paiement Stripe (zéro code), par exemple 3 mois à prix réduit, accès garanti à l'ouverture mi‑janvier, remboursable si le produit n'est pas livré. C'est légal si la date et les fonctions promises sont claires.

---

## 4. Calendrier résumé

| Semaine | Code | Démarches |
|---|---|---|
| 30 nov. | Fusion des PR, étiquette de sauvegarde, mise en pause des modules | Micro‑entreprise, Stripe, Google OAuth, domaine |
| 7 déc. | Mise en ligne, clé IA à nous | Suivi des démarches |
| 14 et 21 déc. | Envoi Gmail, moteur de séquences, import CSV | (Option : prévente fondateur) |
| 28 déc. | Stripe, essai gratuit, accès abonnés | |
| 4 janv. | Textes honnêtes, pages légales, sécurité, test complet | |
| 11 janv. | Bêta fermée | Recruter 5 à 10 testeurs |
| 18 et 25 janv. | Lancement payant | Prospection des premiers clients |

Marge : environ une semaine de battement est déjà comptée en janvier. Si quelque chose glisse, on coupe d'abord l'import CSV (ajout manuel suffisant) puis l'arrêt automatique sur réponse (statut à changer à la main), jamais le paiement ni l'envoi.

---

## 5. Cartographie : ce qu'on met de côté pour la V1

Rien n'est supprimé. Chaque module mis en pause garde son code, sa route et son entrée dans le menu (avec le badge « Bientôt »). La page affiche l'écran « pas encore prêt » (`FeatureNotReady`, déjà créé pour l'Académie).

**Pourquoi un interrupteur plutôt qu'un projet à part :** déplacer les fichiers casserait les imports et créerait des conflits avec les PR en cours. Avec un interrupteur, le code reste intact et testé. Pour plus de sécurité, l'étiquette Git `pre-mvp-snapshot` garde une copie figée de tout le projet avant le tri.

**Pour rallumer un module :** mettre la variable d'environnement indiquée à `true` puis relancer le build.

### 5.1 Modules gardés dans le MVP

| Page / module | Fichiers principaux | Travail MVP |
|---|---|---|
| Page d'accueil, produit, sécurité, support | `frontend/routes/index.tsx`, `product.tsx`, `security.tsx`, `support.tsx`, `components/landing/` | Textes honnêtes uniquement |
| Tarifs + paiement | `routes/pricing.tsx`, `components/payment/`, `lib/data/pricing-strategy.ts`, `lib/payment/order.ts` | Brancher Stripe, textes honnêtes |
| Connexion, inscription, onboarding | `routes/login.tsx`, `signup.tsx`, `onboarding.tsx`, `src/server/auth/` | Rien (Google seul) |
| Tableau de bord | `routes/app/index.tsx` | Afficher les vrais chiffres. Les widgets qui reposent sur des données de démo sont masqués |
| Prospects | `routes/app/people/` | Import CSV, inscription en séquence |
| Entreprises | `routes/app/companies/` | Rien après #5 |
| Deals | `routes/app/deals/` | Rien après #5 |
| Séquences | `routes/app/sequences/`, `src/server/sequences/` | Envoi, moteur, arrêt sur réponse |
| Tâches | `routes/app/tasks/` | Recevoir les étapes LinkedIn/appel |
| Emails (boîte Gmail) | `routes/app/emails/`, `src/server/mail/` | Envoi. Seul Gmail est actif, les autres fournisseurs (Outlook, Yahoo, iCloud, IMAP) passent en « Bientôt » |
| Paramètres | `routes/app/settings/`, `components/settings/` | Facturation → portail Stripe |
| Pages légales | `routes/legal.*.tsx`, `lib/core/legal-config.ts` | Remplir les champs |
| Documentation | `routes/docs.*.tsx` | `docs.workflows` et `docs.enrichissement` passent en « Bientôt » |

### 5.2 Modules mis en pause pour la V1

| Module | Route | Fichiers | Raison | Variable pour le rallumer |
|---|---|---|---|---|
| Académie | `/app/academy` | `academy/`, `backend/academy/` (API Go) | Déjà en pause (#8) | `VITE_FEATURE_ACADEMY` |
| Workflows | `/app/workflows` | `lib/workflow/`, `lib/workflow-engine/`, `components/workflow/` | Déjà en pause (#8), trop gros à maintenir | `VITE_FEATURE_WORKFLOWS` |
| Enrichissement | `/app/enrichment` | `lib/enrichment/` (API simulée), `components/enrichment/` | Données de démo, un vrai fournisseur coûte de l'argent par contact | `VITE_FEATURE_ENRICHMENT` |
| Appels | `/app/calls` | `routes/app/calls/` | Données de démo, pas de téléphonie | `VITE_FEATURE_CALLS` |
| Visiteurs du site | `/app/visitors` | `routes/app/visitors/` | Données de démo, pas de traceur | `VITE_FEATURE_VISITORS` |
| Rendez‑vous / liens de réservation | `/app/meetings` | `lib/meetings/booking-mock.ts`, `components/meetings/` | Données de démo | `VITE_FEATURE_MEETINGS` |
| Formulaires | `/app/forms` | `routes/app/forms/` | Pas de collecte réelle | `VITE_FEATURE_FORMS` |
| Conversations multicanales (LinkedIn, WhatsApp, SMS, Instagram) | `/app/conversations` | `lib/conversations-mock.ts`, `components/conversations/` | Données de démo, chaque canal est une intégration à part | `VITE_FEATURE_CONVERSATIONS` |
| Leadex IA | `/app/leadex-ia` | `components/leadex-ia/` | Catalogue d'actions sans exécution réelle | `VITE_FEATURE_LEADEX` |
| Assistant IA (chat latéral) | bouton du dock, `AssistantSidebar` | `components/ai-assistant/`, `lib/ai/assistant-*` | Réponses simulées | `VITE_FEATURE_ASSISTANT` (le bouton est masqué) |
| Hub | `/app/hub` | `routes/app/hub/` | Doublon du tableau de bord | `VITE_FEATURE_HUB` |
| Listes | `/app/lists` | `routes/app/lists/` | Restent dans le navigateur (hors #5) | `VITE_FEATURE_LISTS` |
| Éléments enregistrés | `/app/saved` | `routes/app/saved/` | Restent dans le navigateur (hors #5) | `VITE_FEATURE_SAVED` |
| Analytics | `/app/analytics` | `routes/app/analytics/`, `lib/analytics/` | À revoir une fois qu'il y a de vraies données d'envoi | `VITE_FEATURE_ANALYTICS` |
| Connexion email + mot de passe | `/login`, `/signup` | `src/server/auth/better-auth.server.ts` | Déjà désactivée, Google suffit | `BETTER_AUTH_ENABLED` (existant) |
| Plan sur mesure | page tarifs | `lib/data/custom-plan.ts`, `components/payment/custom-plan-builder.tsx` | Prix non standard, à vendre à la main | `VITE_FEATURE_CUSTOM_PLAN` |

Les illustrations et composants décoratifs des pages gardées restent en place.

### 5.3 Ordre conseillé pour la V1 (après les premiers clients)

1. Analytics des séquences (taux d'ouverture et de réponse) : les données existeront grâce au moteur d'envoi.
2. Assistant IA branché sur un vrai modèle (avec les clés de la PR #9).
3. Enrichissement avec un seul fournisseur (ex. Dropcontact, français et conforme RGPD), facturé en crédits.
4. Listes et éléments enregistrés en base.
5. Outlook, puis les autres boîtes mail.
6. Workflows, puis Académie.

---

## 6. Ce dont j'ai besoin de toi

1. **Valider ce plan** (ou dire ce que tu veux changer).
2. **Ton statut légal** : as‑tu déjà une micro‑entreprise ou un SIRET ? Sinon, c'est la toute première chose à lancer.
3. **Les comptes à créer à ton nom** (je ne peux pas le faire à ta place) : Stripe, hébergeur, clé IA (Mistral ou Anthropic), Google Cloud (déjà fait pour la connexion).
4. **Fusionner les PR #3, #6, #4, #2, #5, #7, #9** dans cet ordre, ou me dire de le faire.
