# Clés API des réglages : rangées chiffrées dans la base

Date : 29/11/2026. Statut : en attente de validation.

## Pourquoi

Les clés saisies dans les réglages sont stockées en clair dans le navigateur (`localStorage`, `leadcortex_api_keys`) alors que le panneau annonce qu'elles sont chiffrées. Une extension ou un script injecté peut les lire, et une clé volée coûte de l'argent.

## Objectifs

- Une seule rangée, chiffrée dans la base, pour le questionnaire et les réglages.
- L'écran garde son apparence et ses fonctions : plusieurs clés par service, nom, ajout, remplacement, pause, révocation (une ou toutes), historique, oubli.
- Le navigateur envoie une clé une fois et ne la revoit jamais.

## Non-objectifs et anti-objectifs

- Pas de branchement de l'IA : l'assistant reste simulé, la « pause » est seulement enregistrée.
- Échec si une clé complète reste dans le navigateur, revient dans une réponse, apparaît dans un journal, ou si un utilisateur touche la clé d'un autre.
- Échec si le travail non commité de l'utilisateur est écrasé ou commité.

## Approches

- **A. Garder tout ce que fait l'écran (retenue par vous)** : la table évolue.
- B. Une clé par service avec la table actuelle : plus simple, mais perd les clés multiples, la pause et l'historique.

## Conception

- `user_api_keys` reçoit un identifiant propre, un nom (60 caractères max), un état (`active`, `paused`, `revoked`), les dates de création, de dernière utilisation et de révocation. La contrainte « une par service » disparaît. Migration sans perte des clés déjà enregistrées, qui restent déchiffrables.
- Révoquer efface le chiffré et garde seulement les derniers caractères pour l'historique. Historique limité à 10 révoquées ; 20 clés non révoquées au maximum par utilisateur.
- Fonctions serveur : lister (sans jamais de clé), ajouter, remplacer, mettre en pause ou réactiver, révoquer, tout révoquer, oublier, vider l'historique. Session confirmée, contrôle d'origine, `withUser`, entrées strictes.
- Le questionnaire ajoute une clé, ou remplace la plus récente non révoquée du même service.
- `useApiKeys` passe par ces fonctions ; panneaux et sélecteur de modèle gardent leur interface. Chargement et échec affichés en français.
- L'ancienne entrée `localStorage` est effacée au premier chargement. Les clés qu'elle contenait sont à ressaisir.
- La phrase « Vos clés restent chiffrées » devient vraie ; « mettre en pause » est conservé.

## Fichiers contenant du travail non commité

`ApiKeysPanel.tsx`, `CapabilitiesPanel.tsx`, `model-selector-types.ts`, `model-selector.tsx` : seules les lignes de ce chantier sont modifiées et indexées.

## Vérification

Tests : isolation entre deux utilisateurs, aucune clé en clair en base ni en réponse, révocation qui efface le chiffré, limites, ancienne entrée navigateur effacée. Parcours réel dans le navigateur. Relecture de sécurité indépendante.

## Laissé au constructeur

Noms internes, forme de la migration, correspondance entre les noms de services du questionnaire et ceux des réglages.
