// frontend/components/ai-assistant/message-demo.ts
// Conversation de démonstration : montre chaque élément que le chat sait afficher.

import { DEMO_CHART_URL } from "@/lib/files/demo-files";
import { LOGO_SVG } from "@/lib/files/demo-samples";

const LOGO_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(LOGO_SVG)}`;
import type { AssistantAttachment, AssistantMessage } from "./assistant-engine";

let seq = 0;
const id = () => `demo_${Date.now()}_${seq++}`;
const MB = 1024 * 1024;

export function demoConversation(): AssistantMessage[] {
  const now = Date.now();
  const firstReply: AssistantMessage = {
    id: id(),
    role: "agent",
    text: [
      "Voici une première lecture, à affiner :",
      "",
      "- Commencez par les comptes qui recrutent.",
      "- Relancez ceux qui ont ouvert sans répondre.",
    ].join("\n"),
    createdAt: now - 118_000,
  };

  return [
    {
      id: id(),
      role: "user",
      text: "Analyse mes prospects et propose-moi un plan pour la semaine.",
      createdAt: now - 120_000,
    },
    {
      id: id(),
      role: "agent",
      reasoning: {
        text: [
          "La demande porte sur un plan de semaine à partir des prospects de la base.",
          "Je regarde d'abord les signaux récents : recrutements, levées, ouvertures d'emails.",
          "12 prospects ont un signal de moins de 7 jours ; 4 ont ouvert un email sans répondre.",
          "Je classe par urgence, puis je répartis sur la semaine pour rester réaliste (3 à 4 actions par jour).",
        ].join("\n"),
        durationMs: 6_400,
      },
      steps: [
        { label: "Lecture des prospects", detail: "48 fiches, 12 avec un signal récent" },
        { label: "Lecture de l'historique des emails", detail: "4 ouvertures sans réponse" },
        { label: "Recherche web", detail: "Actualités de Novacorp et Helios Labs" },
      ],
      text: [
        "## Plan de la semaine",
        "",
        "Trois priorités, dans cet ordre :",
        "",
        "1. **Novacorp** recrute un CTO : premier contact aujourd'hui.",
        "2. **Helios Labs** vient de lever 12 M€ : appel avant jeudi.",
        "3. **Kiwix** a ouvert deux emails sans répondre : relance courte.",
        "",
        "### À faire",
        "",
        "- [x] Mettre à jour les scores (fait ce matin)",
        "- [ ] Enrôler Novacorp dans la séquence `Recrutement CTO`",
        "- [ ] Préparer l'appel Helios Labs",
        "- [ ] Relancer Kiwix sur LinkedIn",
        "",
        "> Un prospect qui recrute répond en moyenne deux fois plus vite dans les 10 jours qui suivent l'annonce.",
        "",
        "---",
        "",
        "Détail des signaux dans la [fiche Novacorp](https://app.leadcortex.io/app/companies) et dans l'onglet *Activité*.",
      ].join("\n"),
      sources: [
        { title: "Novacorp recrute un CTO", url: "https://www.welcometothejungle.com/fr" },
        { title: "Helios Labs lève 12 M€", url: "https://www.maddyness.com/" },
      ],
      createdAt: now - 110_000,
    },
    {
      id: id(),
      role: "user",
      text: "Écris-moi la fonction de score en TypeScript, puis la requête SQL pour lister les leads chauds.",
      createdAt: now - 90_000,
      versions: [
        {
          text: "Écris-moi la fonction de score.",
          tail: [firstReply],
        },
        {
          text: "Écris-moi la fonction de score en TypeScript, puis la requête SQL pour lister les leads chauds.",
          tail: [],
        },
      ],
      versionIndex: 1,
    },
    {
      id: id(),
      role: "agent",
      reasoning: {
        text: [
          "Deux livrables : une fonction TypeScript et une requête SQL.",
          "Pour le score, trois facteurs : taille, signal, fraîcheur du dernier contact.",
          "",
          "Première idée, trop simple :",
          "",
          "```typescript",
          "const score = lead.employees > 100 ? 80 : 40;",
          "```",
          "",
          "Elle ignore le signal d'intention, qui prédit mieux la réponse. Je pondère plutôt : signal 50 %, taille 30 %, fraîcheur 20 %.",
          "Pour la requête, je filtre à 70 et je trie par signal le plus récent.",
        ].join("\n"),
        durationMs: 9_200,
      },
      text: [
        "Le signal d'intention pèse plus lourd que la taille de l'entreprise :",
        "",
        "```typescript",
        "type Lead = {",
        "  employees: number;",
        "  signal: 'recrutement' | 'levee' | 'expansion' | null;",
        "  lastTouchDays: number;",
        "};",
        "",
        "// Poids de chaque signal d'intention",
        "const SIGNAL_WEIGHT: Record<string, number> = {",
        "  recrutement: 0.4,",
        "  levee: 0.35,",
        "  expansion: 0.25,",
        "};",
        "",
        "export function scoreLead(lead: Lead): number {",
        "  const size = Math.min(1, lead.employees / 200);",
        "  const signal = lead.signal ? SIGNAL_WEIGHT[lead.signal] : 0;",
        "  const freshness = Math.max(0, 1 - lead.lastTouchDays / 30);",
        "  return Math.round((size * 0.3 + signal * 0.5 + freshness * 0.2) * 100);",
        "}",
        "```",
        "",
        "Et la requête pour les leads au-dessus de 70 :",
        "",
        "```sql",
        "-- Leads chauds, du plus récent au plus ancien",
        "SELECT name, company, score",
        "FROM leads",
        "WHERE score >= 70",
        "ORDER BY last_signal_at DESC",
        "LIMIT 20;",
        "```",
      ].join("\n"),
      createdAt: now - 85_000,
    },
    {
      id: id(),
      role: "user",
      text: "Compare mes 4 meilleurs comptes.",
      createdAt: now - 60_000,
    },
    {
      id: id(),
      role: "agent",
      text: [
        "| Compte | Secteur | Signal | Score | Action |",
        "|--------|---------|--------|------:|--------|",
        "| Novacorp | SaaS | Recrutement CTO | 92 | Enrôler aujourd'hui |",
        "| Helios Labs | FinTech | Levée 12 M€ | 87 | Appel J+2 |",
        "| Kiwix | Retail | Expansion US | 78 | LinkedIn J+1 |",
        "| Atria Cloud | Infra | Aucun | 61 | Suivi mensuel |",
        "",
        "Les trois premiers représentent **plus de 60 %** du potentiel du pipeline.",
      ].join("\n"),
      createdAt: now - 55_000,
    },
    {
      id: id(),
      role: "user",
      text: "Voici mes fichiers, fais-en la synthèse.",
      createdAt: now - 30_000,
      attachments: [
        { id: id(), name: "prospects.csv", size: 12_480, kind: "document" },
        { id: id(), name: "brief.txt", size: 2_104, kind: "document" },
        { id: id(), name: "rapport-q3.pdf", size: 640_000, kind: "document" },
        { id: id(), name: "exports.zip", size: 860_000, kind: "document" },
        { id: id(), name: "proposition.docx", size: 48_200, kind: "document" },
        { id: id(), name: "pipeline.xlsx", size: 21_900, kind: "document" },
        { id: id(), name: "pitch.pptx", size: 1_240_000, kind: "document" },
        { id: id(), name: "pipeline.svg", size: 1_400, kind: "image", url: DEMO_CHART_URL },
      ],
    },
    {
      id: id(),
      role: "agent",
      steps: [
        { label: "Lecture de prospects.csv", detail: "248 lignes, 9 colonnes" },
        { label: "Lecture de brief.txt et rapport-q3.pdf" },
        { label: "Extraction de exports.zip", detail: "3 fichiers CSV lus" },
      ],
      text: [
        "Synthèse des 8 fichiers (cliquez sur un fichier pour l'ouvrir en grand) :",
        "",
        "- **248 prospects**, dont 31 sans email.",
        "- Le brief vise les ETI industrielles de 200 à 2 000 salariés.",
        "- Le rapport du T3 montre un taux de réponse de **14 %**, en hausse de 3 points.",
        "- La proposition Helios Labs chiffre **12 000 € par an** pour 8 utilisateurs.",
        "- Le pipeline compte 48 opportunités, dont 7 au stade proposition.",
        "",
        "Les fichiers lisibles dépendent du modèle choisi : Claude lit les PDF, les documents Office, les images et les archives ZIP ; d'autres modèles en lisent moins.",
      ].join("\n"),
      suggestions: [
        "Complète les 31 emails manquants",
        "Crée une séquence pour les ETI industrielles",
        "Compare le T3 avec le T2",
      ],
      createdAt: now - 25_000,
    },
    {
      id: id(),
      role: "user",
      text: "",
      createdAt: now - 15_000,
      attachments: [
        { id: id(), name: "budget.ods", size: 9_800, kind: "document" },
        { id: id(), name: "contrat.odt", size: 7_300, kind: "document" },
        { id: id(), name: "devis.rtf", size: 1_100, kind: "document" },
        { id: id(), name: "export-prospects.tsv", size: 640, kind: "document" },
        { id: id(), name: "config.json", size: 420, kind: "document" },
        { id: id(), name: "score.ts", size: 690, kind: "document" },
        { id: id(), name: "page.html", size: 380, kind: "document" },
        { id: id(), name: "flux.xml", size: 300, kind: "document" },
        { id: id(), name: "logo.svg", size: 1_200, kind: "image", url: LOGO_URL },
        { id: id(), name: "capture.png", size: 38_000, kind: "document" },
        { id: id(), name: "visuel-campagne.jpg", size: 96_000, kind: "document" },
      ],
    },
    {
      id: id(),
      role: "agent",
      text: "Bien reçu les 11 fichiers. Cliquez sur l'un d'eux pour l'ouvrir en grand, puis sur **Modifier** : les outils s'adaptent au format (annotation pour les images, tableur, traitement de texte, éditeur de code, dessin vectoriel pour le SVG).",
      createdAt: now - 12_000,
    },
  ];
}

/** Fichiers en attente : chacun montre un cas d'erreur différent sous son nom. */
export function demoQueuedAttachments(): AssistantAttachment[] {
  return [
    { id: id(), name: "notes-reunion.md", size: 4_200, kind: "document" },
    { id: id(), name: "maquette.psd", size: 4_800_000, kind: "document" },
    { id: id(), name: "scene.blend", size: 8_510_000, kind: "document" },
    { id: id(), name: "export-complet.zip", size: 45 * MB, kind: "document" },
    { id: id(), name: "catalogue.pdf", size: 62 * MB, kind: "document" },
  ];
}
