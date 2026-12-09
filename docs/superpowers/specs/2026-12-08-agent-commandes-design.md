# Agent IA : dictionnaire de commandes, superviseur, interface

## Pourquoi
L'utilisateur de Sonavit ne doit presque rien faire lui-même : il écrit une demande,
l'agent agit sur le site en tapant des commandes. Le site doit pouvoir utiliser
plusieurs modèles, et un modèle faible (Mistral) doit donner un résultat proche de
Sonnet, sans réglage au cas par cas.

## Objectifs (premier lot)
- Un dictionnaire unique des commandes, avec 4 nouvelles commandes réelles :
  afficher la carte, ouvrir le Tableur, ranger des prospects dans une liste, exporter
  un CSV rendu dans le chat.
- Un superviseur gratuit (du code, pas un modèle) qui choisit les commandes.
- Le chat façon Claude Code : vide au départ, blocs repliables « A exécuté › ».
- Un terminal de l'agent, fermé par défaut, qu'on tire depuis le bas.
- Des tests avec un faux modèle.

## Hors du lot
- Brancher de vrais modèles en plus (Mistral, Laya en local sur G:).
- La boucle d'outils native côté serveur, la mise en cache du prompt.
- La commande « ouvrir le navigateur intégré pour chercher sur internet ».
- Réutiliser le dictionnaire dans l'assistant de l'en-tête.

## À éviter
- Un agent qui agit sans que l'utilisateur l'ait demandé (création, envoi).
- Une commande inconnue ou mal formée exécutée : tout passe par le schéma zod.
- Envoyer tout le dictionnaire au modèle à chaque appel.

## Approches étudiées
- **A, retenue** : agrandir la page `/app/agent` existante. On garde ce qui marche
  (6 commandes, espace de travail, plan par mots-clés) et on y ajoute le reste.
- B : tout mettre dans l'assistant de l'en-tête. Écarté : fichier de 1 800 lignes,
  chaque commande changerait la page sous le chat.
- C : boucle d'outils native côté serveur. Reportée : elle n'a de sens qu'avec de
  vrais modèles branchés.

## Conception

### Dictionnaire (`src/shared/domain/agent-commands.ts`)
Une entrée par commande : `type`, schéma zod des paramètres, une ligne de description
pour le modèle, les mots-clés du superviseur. Le serveur et le navigateur lisent le
même fichier. `agentCommandSchema` est construit à partir de lui.

Nouvelles commandes :
- `open_map` : ouvre la section carte de l'espace de travail.
- `open_sheet { list? }` : ouvre le Tableur (`LeadSheetDialog`), sur une liste si nommée.
- `to_list { name }` : crée la liste si elle n'existe pas (`leadListActions.create`) et
  y ajoute les prospects créés pendant la conversation, sinon tous les prospects
  (`leadListActions.add`).
- `export_csv { list? }` : `leadsToCsv` sur la liste ou sur tous les prospects ; le
  fichier apparaît dans le chat comme pièce jointe téléchargeable.

Les exécutions restent dans le navigateur (`frontend/components/agent/use-agent.ts`),
avec les mêmes appels que les pages, dans une table `type → fonction` que TypeScript
oblige à tenir complète.

### Superviseur (`src/shared/domain/agent-supervisor.ts`)
Fonction pure : `supervise(demande) → [{ type, confiance %, paramètres? }]`, qui
généralise l'actuel `ruleBasedCommands`.
- Toutes les commandes utiles sont sûres (≥ 80 %) et leurs paramètres trouvés : on
  exécute sans appeler de modèle. Coût nul.
- Sinon : on appelle le modèle en ne lui décrivant que les commandes retenues
  (5 au plus). Moins de tokens, moins de choix, donc moins d'erreurs pour un modèle
  faible.
- Pas de clé IA : on garde le plan du superviseur, comme aujourd'hui.

Le choix du modèle est injecté : en test, un faux modèle renvoie un plan fixé.

### Interface (page `/app/agent`)
- Chat vide au départ : seulement la barre de saisie. Les suggestions
  (`agent-suggestions.tsx`) vont dans `mis-de-cote/`.
- Chaque commande devient un bloc « A exécuté › Création des prospects ». Déplié :
  la commande (`create_prospects {}`) en police mono, puis son résultat.
- Panneau latéral : l'espace de travail actuel (carte, entreprises, prospects).
- Terminal : une poignée en bas de la page, fermé par défaut. On le tire pour
  l'ouvrir. Il affiche le journal brut : `$ commande`, sortie, durée, erreur.

## Laissé au constructeur
- Les seuils exacts et les mots-clés de chaque commande, réglés par les tests.
- Le rendu exact de la poignée et du bloc repliable, avec le skill `design-pro`.
