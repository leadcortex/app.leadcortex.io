# Dashboard : nouveau début de page et sections par page

Design validé en conversation le 26/11/2026 (version courte).

## Intention

Le début actuel du Dashboard (6 cartes chiffrées animées) est jugé moche. On le remplace par un
début de page plus propre et plus pro, puis on range le reste par page de l'application.
Les sections seront retravaillées une par une plus tard.

## Haut de page

- Message d'accueil selon l'heure locale : « Bonjour » (5 h–12 h), « Bon après-midi » (12 h–18 h),
  « Bonsoir » (18 h–5 h), suivi du prénom. La date et la phrase « N points demandent votre
  attention » restent.
- À droite : un seul bouton engrenage « Personnaliser », dans le style de ceux des pages Prospects
  et Entreprises. Les boutons « Workflows » et « Prospecter » sont retirés (choix par défaut).
- Dessous : l'illustration à gauche, la carte résumé à droite ; empilées sur petit écran.
- Illustration : copie de `G:\Bibliothèque-icone\placeholder\graphique-dashboard.svg` vers
  `public/images/dashboard/illustration-accueil.svg` (527 Ko : l'alléger si possible sans changer
  le rendu).
- Carte résumé : fond à lignes vectorielles fines ; les 6 chiffres actuels (Prospects, Taux de
  réponse, Pipeline pondéré, Taux de gain, Tâches ouvertes, Automatisations), épurés (libellé et
  valeur), chacun avec un bouton vers sa page.
- Les 6 cartes disparaissent avec leur animation (compteur, survol qui soulève, halo, courbe).
  Les sections suivantes ne réutilisent pas ces animations.

## Sections

Chaque section a un séparateur « ───── Nom ───── ». Les cartes existantes sont conservées telles
quelles pour l'instant.

| Section | Blocs |
|---|---|
| Prospects | qualité, prioritaires, signaux chauds, entonnoir, décideurs suggérés |
| Engagement | volume de prospection, canaux d'activité |
| Opportunités | pipeline par étape, opportunités récentes |
| Workflows | exécutions des automatisations |
| Tâches & rendez-vous | à traiter maintenant, tâches, rendez-vous |

- Une section avec un seul bloc réserve une place pour une illustration que l'utilisateur fournira.
- Une section sans aucun bloc à montrer n'apparaît pas.
- Les décideurs suggérés gardent leur règle actuelle de masquage automatique.

## Personnaliser

- Une miniature dessinée de la page : afficher, masquer ou déplacer une section entière, jamais une
  carte seule. Bouton « Réinitialiser ».
- Le même composant sert dans Paramètres > Affichage > Dashboard, à la place des 7 interrupteurs
  (qui n'ont aujourd'hui aucun effet).
- Une seule source de vérité enregistrée sur l'appareil ; un changement se voit tout de suite.
- Les anciens réglages par carte sont abandonnés.

## Correction des réglages Entreprises (paramètres globaux)

- Aujourd'hui ils écrivent dans `leadcortex-companies-preferences-v1`, alors que la page lit `v2` :
  ils sont sans effet. Ils doivent utiliser `frontend/lib/companies/preferences.ts`.
- Ajouter ce qui manque par rapport à l'engrenage de la page : colonnes Intention, Effectif,
  Chiffre d'affaires, Contacts liés ; suggestions d'entreprises ; encadrer chaque tableau.

## Hors périmètre

- Redessin des cartes à l'intérieur des sections.
- Miniatures pour les réglages Prospects et Entreprises.
- Création des illustrations de section.

## Approches envisagées

1. **Miniature visuelle de la page, réglage par section** (retenue) : répond à la demande d'un
   aperçu visuel ; demande un composant dédié.
2. Garder la liste actuelle (œil + flèches), regroupée par section : plus rapide, mais en texte brut,
   ce que l'utilisateur ne veut pas.

## Laissé à la réalisation

Dessin du fond de la carte, détail de la miniature, découpage en fichiers.
