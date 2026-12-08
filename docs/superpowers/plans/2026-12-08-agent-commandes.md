# Agent IA : commandes, superviseur, interface — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'agent de `/app/agent` pilote la carte, le Tableur, les listes et l'export CSV par commandes, choisies par un superviseur gratuit, affichées en blocs « A exécuté › » et dans un terminal tiré.

**Architecture :** un dictionnaire partagé (`src/shared/domain/agent-commands.ts`) décrit chaque commande (schéma zod, description, mots-clés). Un superviseur pur (`agent-supervisor.ts`) note les commandes ; au-dessus du seuil, le navigateur exécute sans modèle, sinon le serveur n'envoie au modèle que les commandes retenues. Les exécutions restent dans `use-agent.ts`.

**Tech Stack :** TypeScript, zod, React, TanStack Start (server functions), Vitest.

**Spec :** `docs/superpowers/specs/2026-12-08-agent-commandes-design.md`

## Global Constraints
- Textes en français, sans tiret long `—` visible, règles `design-pro`.
- Seuil d'exécution sans modèle : 80 %. Au plus 5 commandes décrites au modèle. `MAX_COMMANDS = 6` inchangé.
- Rien de supprimé : ce qui sort de l'interface va dans `mis-de-cote/`.
- Ne pas ouvrir `.env*`, `public/`, `node_modules/`.

## Review Focus
1. Demande sans aucune commande reconnue → aucune exécution, le modèle (ou le message d'aide) répond.
2. `to_list` avec un nom de liste existant (casse différente) → réutilise la liste, ne crée pas de doublon.
3. `export_csv` avec 0 prospect → étape en échec avec message clair, pas de fichier vide.
4. Le modèle renvoie une commande hors des commandes autorisées → ignorée par le serveur.
5. `open_sheet` sur une liste inconnue → ouvre le Tableur sur « Tous ».

---

### Task 1 : Dictionnaire de commandes

**Files :**
- Create : `src/shared/domain/agent-commands.ts`
- Modify : `src/shared/domain/agent.ts` (construire `agentCommandSchema` depuis le dictionnaire)
- Test : `src/shared/domain/agent.test.ts`

**Interfaces — Produces :**
- `AGENT_COMMANDS: readonly CommandSpec[]` avec `CommandSpec = { type; schema: z.ZodObject; summary: string; keywords: RegExp[] }`.
- Nouvelles commandes : `open_map {}`, `open_sheet { list?: string }`, `to_list { name: string (1–80) }`, `export_csv { list?: string }`.
- `describeCommands(types: AgentCommand["type"][]): string` : lignes `- {json exemple} : summary`.

- [ ] Test : `parseAgentReply` garde `{type:"to_list",name:"Lyon"}` et rejette `{type:"to_list"}` sans nom.
- [ ] Test : `describeCommands(["open_map"])` contient `open_map` et pas `search`.
- [ ] Implémenter, `npm run test -- agent` vert, commit.

### Task 2 : Superviseur

**Files :** Create `src/shared/domain/agent-supervisor.ts`, Test `src/shared/domain/agent-supervisor.test.ts`.

**Interfaces — Produces :**
- `supervise(instruction: string): Scored[]`, `Scored = { type; confidence: number /*0–100*/; command?: AgentCommand }` trié par confiance décroissante, entrées à 0 exclues.
- `autoPlan(scored: Scored[]): AgentCommand[] | null` : les commandes si toutes celles notées ≥ 1 ont `confidence ≥ 80` et un `command` complet, sinon `null`.
- `candidates(scored): AgentCommand["type"][]` : les 5 premiers types.
- `ruleBasedCommands` reste exporté et passe par `supervise` (tests existants inchangés).

- [ ] Tests : « affiche la carte » → `autoPlan` = `[open_map]` ; « ouvre le tableur » → `[open_sheet]` ; « mets les prospects dans la liste Lyon puis exporte en csv » → `[to_list{name:"Lyon"}, export_csv{list:"Lyon"}]` ; « bonjour » → `supervise` vide ; « trouve des agences web » (sans ville) → `autoPlan` null.
- [ ] Implémenter (mots-clés + extraction du nom après « liste »), tests verts, commit.

### Task 3 : Serveur, prompt filtré

**Files :** Modify `src/server/agent/agent.server.ts`, `src/shared/domain/agent.ts` (`agentRequestSchema` + `allowed: z.array(type).max(MAX_COMMANDS*2).default([])`). Test : `src/server/agent/agent.server.test.ts`.

**Interfaces — Produces :** `buildSystem(allowed: AgentCommand["type"][]): string` (vide → toutes) ; `planAgentForRequest` filtre les commandes du modèle hors `allowed`.

- [ ] Test : `buildSystem(["open_map"])` ne contient pas `mail_draft`.
- [ ] Implémenter, test vert, commit.

### Task 4 : Exécution des 4 commandes + faux modèle

**Files :** Modify `frontend/components/agent/use-agent.ts`, `frontend/lib/state/store.tsx` (`importLeads` renvoie aussi `ids: string[]`).
Test : `frontend/lib/__tests__/agent-plan.test.ts` (faux modèle).

**Interfaces — Produces (dans `useAgent`) :** `sheet: { list?: string } | null`, `closeSheet()`, `log: LogEntry[]` (`{ id; at; command: string; output?: string; state }`), lignes `step` portent `command: AgentCommand`, lignes `agent` peuvent porter `download: { name; url; size }`.
- Flux `ask` : `supervise` → `autoPlan` non nul : exécuter sans appel serveur, réponse « J'exécute directement. » ; sinon `planAgent({ …, allowed: candidates })`.
- `planTurn(instruction, model)` pur dans `src/shared/domain/agent-supervisor.ts` : renvoie `{ source: "supervisor" | "model", commands }` ; testé avec un faux modèle `async () => ({ reply, commands })`.

- [ ] Test : `planTurn("affiche la carte", fake)` n'appelle pas `fake` ; `planTurn("prépare une relance", fake)` l'appelle avec les candidats.
- [ ] Implémenter les exécuteurs (`open_map` → `show("map")` ; `open_sheet` → `sheet` ; `to_list` → `leadListActions.create/add` sur ids créés ou tous ; `export_csv` → `leadsToCsv` + `URL.createObjectURL`), commit.

### Task 5 : Chat « A exécuté › », terminal, Tableur

**Files :** Modify `frontend/components/agent/agent-page.tsx` ; Create `frontend/components/agent/agent-terminal.tsx` ; move `frontend/components/agent/agent-suggestions.tsx` → `mis-de-cote/frontend/components/agent/` (+ ligne au README).

- [ ] Bloc `step` : `<details>` ; résumé « A exécuté › {label} » + icône d'état ; déplié : commande en `font-mono` puis résultat.
- [ ] Ligne `agent` avec `download` : `AttachmentDownloadCard`.
- [ ] `AgentTerminal` : poignée 12 px en bas, fermé par défaut, tirer (pointer events) ou clic/Entrée pour ouvrir, hauteur 120–60 % de la vue, journal mono défilant.
- [ ] `LeadSheetDialog` rendu quand `agent.sheet`.
- [ ] `npm run lint`, `npm run build`, vérif navigateur 390 et 1280 px, commit.
