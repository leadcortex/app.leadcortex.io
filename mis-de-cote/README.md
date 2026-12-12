# Mis de côté pour le MVP

Ce dossier garde tout le code des modules qui ne sont pas prêts pour le lancement.
**Rien n'est supprimé** : chaque fichier est rangé ici au même chemin qu'avant,
précédé de `mis-de-cote/`. Exemple :

```
frontend/routes/app/workflows/index.tsx
→ mis-de-cote/frontend/routes/app/workflows/index.tsx
```

Ce dossier n'est ni compilé ni vérifié par TypeScript (il n'est pas dans
`tsconfig.json`), et le site ne le voit pas : les pages n'existent plus et aucun
lien n'y mène (barre latérale, barre mobile, recherche, onglets, raccourcis,
tableau de bord, notifications, assistant).

## Ce qui reste dans le MVP

| Section | Page |
|---|---|
| Dashboard | `/app` |
| Prospects | `/app/people` |
| Entreprises | `/app/companies` |
| Emails (Gmail) | `/app/emails` |
| Séquences | `/app/sequences` (branchées sur le serveur ; envoi automatique pas encore actif) |
| Paramètres | Profil, Facturation, Général, Sécurité, Intégrations, Capacités (modèles d'IA et clés API) |
| Assistant IA | bouton « IA », branché sur `/api/assistant` |

## Clés API : pause, nom et historique

L'ancien panneau (`components/settings/panels/ApiKeysPanel.tsx`, `hooks/use-api-keys.ts`)
gardait les clés **en clair dans le navigateur**. Il offrait la mise en pause, un nom
par clé, plusieurs clés par fournisseur et l'historique des révocations. Pour les
remettre, il faudra des colonnes côté serveur : ne pas recopier ces fichiers tels quels.

## Ce qui est rangé ici

| Module | Pages (`frontend/routes/app/…`) | Code qui va avec |
|---|---|---|
| Académie | `academy/` | le reste de l'Académie est toujours dans `academy/` à la racine |
| Analyses | `analytics/` | |
| Appels | `calls/` | `components/hub/calls-view.tsx` |
| Conversations | `conversations/` | `components/conversations/`, `lib/conversations-mock.ts` |
| Opportunités | `deals/` | widget « Opportunités récentes » (voir plus bas) |
| Enrichissement | `enrichment/` | `components/enrichment/`, `lib/enrichment/` |
| Formulaires | `forms/` | |
| Hub | `hub/` | `components/hub/` |
| Leadex IA | `leadex-ia/` | `components/leadex-ia/` |
| Listes | `lists/` | `components/hub/lists-view.tsx` |
| Rendez-vous | `meetings/` | `components/meetings/`, `lib/meetings/booking-mock.ts` |
| Éléments enregistrés | `saved/` | `components/hub/saved-view.tsx` |
| Tâches | `tasks/` | `components/tasks/task-card.tsx` |
| Visiteurs | `visitors/` | |
| Workflows | `workflows/` | `components/workflow/`, `lib/workflow/`, `lib/workflow-engine/`, `data/workflow-blocks-catalog.tsx` |

Affichage et Notifications sont revenus dans le MVP (la copie de `NotificationsPanel.tsx` gardée
ici contient les interrupteurs d'alertes, pas encore branchés).

Paramètres rangés (`frontend/components/settings/…`) : Mémoire, Réfléchir, Temps et concision,
Compétences (`panels/SkillsPanel.tsx`, `skill-modal.tsx`, `file-drop-zone.tsx`),
Connecteurs, Plugins.

Widgets du tableau de bord rangés : Tâches, Prochains rendez-vous, Opportunités
récentes, dans `frontend/components/dashboard/archived-widgets.tsx`.

Tests qui vérifiaient ces écrans : `frontend/lib/__tests__/`
(`companies-settings`).

Les composants communs (boutons, tableaux, icônes, illustrations, styles) n'ont
pas bougé : ils servent aussi aux pages du MVP.

## Remettre un module (pour la V1)

Exemple avec les Workflows :

1. Remettre les fichiers à leur place :
   ```
   git mv mis-de-cote/frontend/routes/app/workflows frontend/routes/app/workflows
   git mv mis-de-cote/frontend/components/workflow/* frontend/components/workflow/
   git mv mis-de-cote/frontend/lib/workflow frontend/lib/workflow
   git mv mis-de-cote/frontend/lib/workflow-engine/* frontend/lib/workflow-engine/
   git mv mis-de-cote/frontend/data/workflow-blocks-catalog.tsx frontend/data/
   ```
2. Réactiver le module : mettre `VITE_FEATURE_WORKFLOWS=true` dans les variables
   (fichier `.env` en local, onglet Environment sur Render). La liste des
   interrupteurs est dans `frontend/lib/core/feature-flags.ts`.
3. Lancer `npm run build` puis `npx tsc --noEmit` et corriger ce qui manque.

Pour un paramètre : remettre son panneau dans `frontend/components/settings/panels/`,
ajouter sa clé dans `MVP_SETTINGS` (`frontend/components/settings/settings-context.tsx`)
et son `case` dans `settings-panels.tsx`.

Pour un widget du tableau de bord : recoller son code à la fin de
`frontend/components/dashboard/dashboard-widgets.tsx` et rajouter son entrée dans
`WIDGETS` (`frontend/routes/app/index.tsx`).

L'historique Git garde aussi l'état d'avant (commit de fusion de la PR #13) :
`git show 33bda8e:<chemin>` affiche n'importe quel fichier tel qu'il était.

## Ajouts du 2 décembre (sauvegarde locale du 29 novembre)

Rangés ici en récupérant le travail local : cartes du tableau de bord Tâches,
Rendez-vous et Opportunités (`components/dashboard/agenda-cards.tsx` et
`opportunity-cards.tsx`, versions complètes), carte Workflows
(`components/dashboard/workflows-card.tsx`), éditeur de formulaires
(`components/forms/form-builder.tsx`, `lib/forms/embed.ts`), pages
`deals/new.tsx`, `forms/$id.tsx`, `forms/new.tsx`, et
`components/enrichment/enrich-launcher.tsx`, `source-list.tsx`.

## Prospects : boutons sans traitement réel

Rangés dans `frontend/components/people/actions-hors-mvp.tsx` (code d'origine en
commentaire) et `frontend/components/people/call-dialog.tsx` (softphone simulé) :
« Enrichir », « Ajouter à une séquence », « Trouver » (email / téléphone), l'envoi
d'email simulé. Les menus les réaffichent dès qu'une vraie action leur est passée.

## Emails : ancien écran

L’écran d’origine (boîte de démonstration, report, envoi programmé, gestion locale des
libellés) est dans `frontend/routes/app/emails/`, `frontend/components/mail/` (les logos de messagerie sont revenus dans
`frontend/components/mailbox/`),
`frontend/hooks/use-gmail-*.ts` et `frontend/lib/mail/`. La page actuelle est la boîte
Gmail réelle (`frontend/components/mailbox/`).

## Barre mobile en haut

L’option « Barre en haut » recouvrait l’en-tête. Le réglage d’origine est dans
`frontend/components/settings/panels/DisplayPanel.barre-en-haut.tsx` ; pour la remettre,
reprendre aussi `readMobileNavSide` dans `frontend/lib/core/layout-prefs.ts`.

## Tableau de bord sans données inventées

Widget « Volume de prospection » (courbe fictive) retiré de `WIDGETS` ; `TrendChart` reste dans `components/dashboard/dashboard-charts.tsx`. Indicateur « Taux de réponse » retiré (pas de source réelle). Bouton « Voir la démo » de l’accueil vide : version d’origine dans `frontend/components/onboarding/empty-dashboard.avec-demo.tsx`.

## Ancienne page d'accueil (décembre 2026)

`frontend/components/landing/` garde l'ancienne version de l'accueil : l'ordinateur animé au scroll
(`lead-cortex-tablet.tsx`), les cartes de fonctionnalités, les deux bandeaux de logos, le hero à onglets,
les anciennes versions de Pour qui, Docs, footer, `landing.css` et la route (`index-route.tsx`).
La nouvelle page reprend l'écran produit en HTML (`landing-product.tsx`) et les courbes marines (`landing-curves.tsx`).
