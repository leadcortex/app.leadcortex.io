# Plan : fonction « Tableur » (prospects)

Décisions prises avec le fondateur le 07/12/2026. **Plan validé le 07/12/2026.**

| Sujet | Choix |
|---|---|
| Emplacement | Modale presque plein écran, même style que la visionneuse de fichiers de l'assistant IA |
| Listes | Nouvelle notion « Liste » nommée ; un prospect peut être dans plusieurs listes |
| Rôles | Étiquettes libres existantes (`tags`), plusieurs par prospect |
| Ordre | Enregistré en base, **un ordre par liste** (et un ordre global pour « Tous les prospects ») |
| Sauvegarde | Automatique à la sortie de cellule, Ctrl+Z pour annuler |
| Périmètre | Prospects d'abord ; entreprises ensuite avec le même composant |

## Étapes

1. **Base (migration Drizzle)**
   - `lead_lists` : id, user_id, name, created_at.
   - `lead_list_items` : list_id, lead_id, position (unique list_id + lead_id).
   - `prospects.position` pour l'ordre global.
   - Fonctions serveur : créer / renommer / supprimer (corbeille) une liste, ajouter / retirer des prospects, réordonner (liste ou global). Contrôle d'accès par utilisateur, comme `prospects.server.ts`.
2. **Ordre global en base** : brancher `reorderLeads` (page Prospects) sur la nouvelle fonction, pour que l'ordre « Manuel » survive au rechargement.
3. **Modale Tableur** : bouton « Tableur » sur la page Prospects ; réutiliser la coque de `frontend/components/file-viewer/` et `sheet-editor.tsx`.
   - Onglets en bas : « Tous les prospects » + une feuille par liste, « + » pour créer.
   - Toutes les lignes sur une seule feuille (pas de pagination), glisser-déposer des lignes, aussi vers un onglet pour ajouter à une liste.
4. **Édition des cellules** : nom, poste, entreprise, email, téléphone, étape, score ; enregistrement automatique (`updateLead`), Ctrl+Z via l'annulation native (`use-undo-sink`).
5. **Étiquettes** : colonne « Étiquettes » avec puces de couleur, ajout/retrait au clic, filtre par étiquette.
6. **Export CSV** : bouton sur chaque onglet, fichier nommé comme la liste (`Salon Lyon.csv`), dans l'ordre affiché ; réutilise `frontend/lib/people/csv.ts`.
7. **Tests** : fonctions serveur (accès, ordre), export CSV, puis vérification dans le navigateur.

## Hors de ce plan
- Tableur des entreprises (après validation de la version prospects).
- Partage de listes entre membres d'une équipe.
