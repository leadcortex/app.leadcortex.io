# Dashboard par sections : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nouveau début de page du Dashboard, blocs rangés en sections par page, réglage par section avec miniature, réglages Entreprises réparés.

**Architecture:** Un module pur (`frontend/lib/dashboard/`) porte l'accueil, la liste des sections et leur préférence. La page et les Paramètres partagent le même composant miniature. Les réglages Entreprises globaux passent par le module de préférences que la page lit déjà.

**Tech Stack:** React, TanStack Router, Tailwind, Vitest (`renderToStaticMarkup`, pas de DOM simulé).

**Spec:** `docs/superpowers/specs/2026-11-26-dashboard-sections-design.md`

## Global Constraints

- Textes en français. Icônes importées de `@/components/icons` uniquement.
- Suivre le skill `design-pro` pour tout ce qui est visuel.
- Aucune des anciennes animations des 6 cartes (compteur, soulèvement au survol, halo, courbe).
- L'arbre de travail contient des changements sans rapport (`package.json`, `lead-cortex-tablet.tsx`, `native-title-tooltip.tsx`, scripts) : ne les ajouter à aucun commit, toujours `git add` fichier par fichier.
- Messages de commit terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Chaque fichier garde le commentaire de chemin en première ligne.

## Review Focus

1. Préférence enregistrée illisible ou d'un ancien format : ordre par défaut, aucune erreur (tâche 1).
2. Préférence enregistrée sans une section ajoutée plus tard : la section apparaît à la fin (tâche 1).
3. Toutes les sections masquées : le haut de page reste, avec un message et le moyen de les réafficher (tâche 4).
4. Section activée mais sans données : ni séparateur orphelin ni vide (tâche 4).
5. Changer un réglage Entreprises global ne doit pas remettre à zéro les autres (tâche 5).

---

### Task 1: Accueil et modèle des sections

**Files:**
- Create: `frontend/lib/dashboard/greeting.ts`, `frontend/lib/dashboard/sections.ts`
- Test: `frontend/lib/__tests__/dashboard-sections.test.ts`

**Interfaces (Produces):**
- `getGreeting(date: Date): "Bonjour" | "Bon après-midi" | "Bonsoir"`
- `type DashSectionId = "prospects" | "engagement" | "deals" | "workflows" | "agenda"`
- `DASH_SECTIONS: { id: DashSectionId; label: string }[]` dans cet ordre : Prospects, Engagement, Opportunités, Workflows, Tâches & rendez-vous
- `type SectionsPrefs = { order: DashSectionId[]; hidden: DashSectionId[] }`
- `DEFAULT_SECTIONS_PREFS`, `DASHBOARD_SECTIONS_KEY = "leadcortex.dashboard.sections.v1"`
- `sanitizeSectionsPrefs(raw: unknown): SectionsPrefs`
- `toggleSection(p: SectionsPrefs, id: DashSectionId): SectionsPrefs`
- `moveSection(p: SectionsPrefs, id: DashSectionId, dir: -1 | 1): SectionsPrefs`
- `readSectionsPrefs()`, `writeSectionsPrefs(p)`
- `useSectionsPrefs(): { prefs; toggle(id); move(id, dir); reset() }`

- [ ] **Step 1: Écrire les tests**

```ts
const at = (h: number, m = 0) => new Date(2026, 10, 26, h, m);
it("choisit l'accueil selon l'heure", () => {
  expect(getGreeting(at(4, 59))).toBe("Bonsoir");
  expect(getGreeting(at(5))).toBe("Bonjour");
  expect(getGreeting(at(11, 59))).toBe("Bonjour");
  expect(getGreeting(at(12))).toBe("Bon après-midi");
  expect(getGreeting(at(18))).toBe("Bonsoir");
});
it("revient au défaut si la préférence est illisible", () => {
  for (const raw of [null, 42, "x", { order: "non" }, { order: ["trend"], hidden: ["kpi"] }])
    expect(sanitizeSectionsPrefs(raw)).toEqual(DEFAULT_SECTIONS_PREFS);
});
it("ajoute à la fin les sections absentes et retire les doublons", () => {
  expect(sanitizeSectionsPrefs({ order: ["agenda", "agenda"], hidden: [] }).order)
    .toEqual(["agenda", "prospects", "engagement", "deals", "workflows"]);
});
it("masque et déplace une section sans sortir des bornes", () => {
  const p = DEFAULT_SECTIONS_PREFS;
  expect(toggleSection(p, "deals").hidden).toEqual(["deals"]);
  expect(toggleSection(toggleSection(p, "deals"), "deals").hidden).toEqual([]);
  expect(moveSection(p, "engagement", -1).order[0]).toBe("engagement");
  expect(moveSection(p, "prospects", -1)).toEqual(p);
  expect(moveSection(p, "agenda", 1)).toEqual(p);
});
```

- [ ] **Step 2:** `npx vitest run frontend/lib/__tests__/dashboard-sections.test.ts` → FAIL (modules absents).
- [ ] **Step 3:** Implémenter. `writeSectionsPrefs` émet l'événement `lc:dashboard-sections` via `queueMicrotask` ; le hook écoute cet événement et `storage`, sur le modèle de `useSidebarSide` (`frontend/lib/core/layout-prefs.ts`). Lecture et écriture protégées par `try/catch` et `typeof window`.
- [ ] **Step 4:** Même commande → PASS.
- [ ] **Step 5:** Commit `feat(dashboard): accueil selon l'heure et modèle des sections`.

### Task 2: Miniature « Personnaliser » et Paramètres du Dashboard

**Files:**
- Create: `frontend/components/dashboard/sections-customizer.tsx`
- Modify: `frontend/components/settings/panels/section-configs.tsx` (`DashboardSectionConfig`), `frontend/components/settings/panels/DisplayPanel.tsx` (`summariesFor`), `frontend/lib/section-display/preferences.ts` (supprimer tout ce qui concerne `DashboardSectionPrefs`)
- Test: `frontend/lib/__tests__/dashboard-customizer.test.tsx`

**Interfaces:**
- Consumes: tâche 1.
- Produces: `SectionsCustomizer(): JSX.Element` (sans props, branché sur `useSectionsPrefs`) ; `summarizeSections(p: SectionsPrefs): string` dans `sections.ts`, format `"5/5 sections affichées"`.

- [ ] **Step 1: Test**

```tsx
const html = renderToStaticMarkup(<SectionsCustomizer />);
for (const s of DASH_SECTIONS) expect(html).toContain(`data-section="${s.id}"`);
expect(html).toContain('aria-label="Masquer Prospects"');
expect(html).toContain("Réinitialiser");
expect(summarizeSections(toggleSection(DEFAULT_SECTIONS_PREFS, "deals"))).toBe("4/5 sections affichées");
```

- [ ] **Step 2:** Lancer → FAIL.
- [ ] **Step 3:** Composant : un dessin de page (bandeau d'accueil fixe, grisé, non réglable, puis une vignette par section dans l'ordre choisi). Chaque vignette a le nom, un dessin SVG propre à la section (barres, courbe, anneau, flux de nœuds, liste cochée) en `currentColor`, et les boutons Afficher/Masquer, Monter, Descendre (`aria-label` = `Masquer X` / `Afficher X`, `Monter X`, `Descendre X`). Une section masquée est atténuée et en pointillés. Doit tenir dans 320 px de large.
- [ ] **Step 4:** `DashboardSectionConfig` rend `<SectionsCustomizer />` ; supprimer les 7 interrupteurs, leur encadré d'aide et les anciens types et fonctions. Le résumé de `DisplayPanel` utilise `summarizeSections(readSectionsPrefs())`.
- [ ] **Step 5:** Tests → PASS ; `npx tsc --noEmit` → aucune erreur nouvelle (noter la sortie avant la tâche pour comparer).
- [ ] **Step 6:** Commit `feat(dashboard): réglage visuel par section`.

### Task 3: Nouveau haut de page

**Files:**
- Create: `public/images/dashboard/illustration-accueil.svg`, `frontend/components/dashboard/dashboard-hero.tsx`
- Modify: `frontend/routes/app/index.tsx` (`DashboardPage`)
- Delete: `frontend/components/dashboard/dashboard-kpis.tsx`
- Test: `frontend/lib/__tests__/dashboard-hero.test.tsx`

**Interfaces:**
- Consumes: `buildKpis(src)`, `getGreeting`, `SectionsCustomizer`.
- Produces: `DashboardHero({ items }: { items: DashboardKpi[] })`.

- [ ] **Step 1: Test** (simuler `Link` de `@tanstack/react-router` par un `<a href={to}>` avec `vi.mock`)

```tsx
const items = [{ id: "leads", label: "Prospects", value: "128", hint: "x", tone: "primary", href: "/app/people" }];
const html = renderToStaticMarkup(<DashboardHero items={items} />);
expect(html).toContain("/images/dashboard/illustration-accueil.svg");
expect(html).toContain("128");
expect(html).toContain('href="/app/people"');
expect(html).toContain('aria-label="Voir Prospects"');
```

- [ ] **Step 2:** Lancer → FAIL.
- [ ] **Step 3:** Copier `G:\Bibliothèque-icone\placeholder\graphique-dashboard.svg` à sa nouvelle place (copie, l'original reste). Essayer de l'alléger (métadonnées Illustrator, précision des tracés) ; comparer un rendu avant/après et garder la copie brute au moindre écart visible.
- [ ] **Step 4:** `DashboardHero` : deux colonnes (illustration à gauche, `alt=""` ; carte à droite), empilées en petit. La carte a un fond de lignes vectorielles fines en SVG `aria-hidden`, aux couleurs du thème, et une liste des chiffres : libellé, valeur, bouton lien. Aucune animation.
- [ ] **Step 5:** Dans `DashboardPage` : titre `` `${getGreeting(new Date())}, ${user.firstName}.` `` ; `actions` réduit à un bouton rond engrenage (icône `Settings`, `aria-label` et `title` « Personnaliser », mêmes classes que le déclencheur de `companies-shared.tsx`) qui ouvre un `Popover` contenant `SectionsCustomizer`. Remplacer `KpiStrip` par `DashboardHero`. Supprimer `LayoutMenu` et `dashboard-kpis.tsx`.
- [ ] **Step 6:** Tests → PASS. Commit `feat(dashboard): nouveau haut de page`.

### Task 4: Sections de la page

**Files:**
- Create: `frontend/components/dashboard/section-divider.tsx`, `frontend/lib/dashboard/layout.ts`
- Modify: `frontend/routes/app/index.tsx`
- Test: `frontend/lib/__tests__/dashboard-layout.test.ts`

**Interfaces:**
- Produces: `buildSections<T extends { section: DashSectionId }>(widgets: T[], prefs: SectionsPrefs, extra: Partial<Record<DashSectionId, boolean>>): { id: DashSectionId; label: string; widgets: T[] }[]`. `widgets` est déjà filtré sur la présence de données ; `extra` signale un contenu hors grille (décideurs suggérés). `SectionDivider({ label }: { label: string })` : trait, nom, trait, nom en `<h2>`.

- [ ] **Step 1: Test**

```ts
const w = [{ id: "a", section: "deals" }, { id: "b", section: "prospects" }] as const;
const ids = (p = DEFAULT_SECTIONS_PREFS, extra = {}) => buildSections([...w], p, extra).map((s) => s.id);
expect(ids()).toEqual(["prospects", "deals"]);
expect(ids(moveSection(DEFAULT_SECTIONS_PREFS, "deals", -1))).toEqual(["prospects", "deals"]);
expect(ids(toggleSection(DEFAULT_SECTIONS_PREFS, "deals"))).toEqual(["prospects"]);
expect(ids(DEFAULT_SECTIONS_PREFS, { workflows: true })).toEqual(["prospects", "deals", "workflows"]);
expect(ids({ ...DEFAULT_SECTIONS_PREFS, hidden: DEFAULT_SECTIONS_PREFS.order })).toEqual([]);
```

- [ ] **Step 2:** Lancer → FAIL. Implémenter. Relancer → PASS.
- [ ] **Step 3:** Dans la page, donner à chaque entrée de `WIDGETS` son champ `section`, dans cet ordre : prospects = `scores`, `priorities`, `signals`, `funnel` (+ décideurs suggérés sous la grille) ; engagement = `trend`, `channels` ; deals = `pipeline`, `deals` ; workflows = `workflows` ; agenda = `insights`, `tasks`, `meetings`. `packRows` s'applique section par section.
- [ ] **Step 4:** Section à un seul bloc de grille et sans contenu `extra` : bloc sur 7 colonnes, à côté d'un emplacement sur 5 colonnes, cadre en pointillés, texte « Illustration à venir ».
- [ ] **Step 5:** Aucune section : message « Toutes les sections sont masquées. » avec un bouton « Tout réafficher » (`reset`).
- [ ] **Step 6:** Supprimer `useDashboardLayout`, `sanitizeLayout`, `LEGACY_DEFAULT_ORDER`, `LAYOUT_KEY` et les imports devenus inutiles.
- [ ] **Step 7:** `npm test` → PASS. Commit `feat(dashboard): blocs rangés par section`.

### Task 5: Réglages Entreprises globaux

**Files:**
- Modify: `frontend/lib/companies/preferences.ts`, `frontend/components/settings/panels/section-configs.tsx` (`CompaniesSectionConfig`), `frontend/components/settings/panels/DisplayPanel.tsx`, `frontend/lib/section-display/preferences.ts` (supprimer la partie Entreprises, qui écrit la clé v1), `frontend/routes/app/companies/route.tsx`
- Test: `frontend/lib/__tests__/companies-settings.test.tsx`

**Interfaces (Produces):** `COMPANY_PREFERENCES_EVENT = "lc:companies-preferences"`, émis par `writeCompanyPreferences` via `queueMicrotask` ; `summarizeCompanies(p: CompanyPreferences): string` dans `lib/companies/preferences.ts`, format `"Confort · 10/page · Toutes"` (`intent` : Tous → Toutes, hot → Chaudes, warm → Tièdes, cold → Froides).

- [ ] **Step 1: Test** (`window` simulé avec `vi.stubGlobal` : un `localStorage` en mémoire et `dispatchEvent`)

```tsx
writeCompanyPreferences({ ...readCompanyPreferences(), showRevenue: false });
writeCompanyPreferences({ ...readCompanyPreferences(), density: "compact" });
expect(readCompanyPreferences()).toMatchObject({ showRevenue: false, density: "compact" });
expect(summarizeCompanies(readCompanyPreferences())).toBe("Compact · 10/page · Toutes");
const html = renderToStaticMarkup(<CompaniesSectionConfig />);
for (const t of ["Intention", "Effectif", "Chiffre d&#x27;affaires", "Contacts liés",
  "suggestions d&#x27;entreprises", "Encadrer chaque tableau"]) expect(html).toContain(t);
```

- [ ] **Step 2:** Lancer → FAIL.
- [ ] **Step 3:** `CompaniesSectionConfig` lit et écrit avec `readCompanyPreferences` / `writeCompanyPreferences` ; « Intention par défaut » règle `intent` (`"Tous"` au lieu de `"all"`). Ajouter « Colonnes visibles » (`showIntent`, `showEmployees`, `showRevenue`, `showContacts`) et « Affichage avancé » (`hideKnownCompanies` sous le libellé « Masquer les suggestions d'entreprises », `tablesInOwnContainer`), sur le modèle de `PeopleSectionConfig`.
- [ ] **Step 4:** La route Entreprises écoute l'événement et recharge ses préférences, pour que le changement se voie sans recharger la page.
- [ ] **Step 5:** `npm test` → PASS. Commit `fix(settings): les réglages Entreprises agissent sur la page`.

### Task 6: Vérification

- [ ] `npm test` → tout passe ; `npx tsc --noEmit` → aucune erreur nouvelle ; `npm run build` → réussit.
- [ ] Serveur de dev sur le port 5199, puis `node scripts/shot.mjs app <dossier scratchpad> dashboard --full --demo` : vérifier ordinateur et mobile, thème clair et sombre.
- [ ] À la main : masquer et déplacer une section depuis l'engrenage et depuis Paramètres ; changer une colonne Entreprises depuis Paramètres et la voir sur la page.
