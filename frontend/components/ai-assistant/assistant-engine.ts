// frontend/components/ai-assistant/assistant-engine.ts

export type AssistantAttachment = {
  id: string;
  name: string;
  size: number;
  kind: "image" | "document" | "context";
  url?: string;
};

export type AssistantFileContent = {
  id: string;
  name: string;
  content: string;
  encoding?: "base64";
  mimeType?: string;
};

/** Une version d'un prompt réécrit, avec les réponses qui l'ont suivie. */
export type PromptVersion = {
  text: string;
  attachments?: AssistantAttachment[];
  tail: AssistantMessage[];
};

/** Réflexion du modèle avant sa réponse (mode raisonnement). */
export type AssistantReasoning = { text: string; durationMs: number };

/** Action effectuée par l'assistant pendant la réponse (recherche, lecture…). */
export type AssistantStep = { label: string; detail?: string };

export type AssistantSource = { title: string; url: string };

export type AssistantMessage = {
  id: string;
  role: "user" | "agent";
  text: string;
  createdAt: number;
  attachments?: AssistantAttachment[];
  pending?: boolean;
  edited?: boolean;
  /** Prompts réécrits : toutes les versions, navigables avec ‹ 2/2 ›. */
  versions?: PromptVersion[];
  versionIndex?: number;
  reasoning?: AssistantReasoning;
  steps?: AssistantStep[];
  sources?: AssistantSource[];
  /** Questions de relance proposées sous la réponse. */
  suggestions?: string[];
};

export const PAGE_LABELS: Record<string, string> = {
  "/app": "Dashboard",
  "/app/people": "Prospects",
  "/app/companies": "Entreprises",
  "/app/lists": "Listes",
  "/app/enrichment": "Enrichissement",
  "/app/sequences": "Séquences",
  "/app/emails": "Emails",
  "/app/calls": "Appels",
  "/app/tasks": "Tâches",
  "/app/meetings": "Meetings",
  "/app/conversations": "Conversations",
  "/app/deals": "Opportunités",
  "/app/workflows": "Workflows",
  "/app/analytics": "Analyses",
  "/app/visitors": "Visiteurs",
  "/app/forms": "Formulaires",
  "/app/saved": "Sauvegardés",
};

export function pageLabel(pathname: string): string {
  if (PAGE_LABELS[pathname]) return PAGE_LABELS[pathname]!;
  const match = Object.keys(PAGE_LABELS)
    .filter((k) => k !== "/app" && pathname.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return match ? PAGE_LABELS[match]! : "Espace de travail";
}

export function contextualSuggestions(pathname: string): string[] {
  const label = pageLabel(pathname);
  const base: Record<string, string[]> = {
    Prospects: [
      "Priorise mes 20 meilleurs prospects",
      "Trouve les doublons dans cette liste",
      "Rédige une accroche pour ce segment",
    ],
    Entreprises: [
      "Quelles entreprises ont un signal d'achat ?",
      "Résume ce compte en 5 points",
      "Compare ces comptes par potentiel",
    ],
    Séquences: [
      "Améliore l'objet de mes emails",
      "Propose une séquence en 5 étapes",
      "Où est le point de rupture de la séquence ?",
    ],
    Emails: ["Réponds à ce fil poliment", "Raccourcis ce message de 40 %", "Relance en 2 lignes"],
    Opportunités: [
      "Quelles opportunités risquent de glisser ?",
      "Prépare mon prochain call",
      "Génère un plan de closing",
    ],
    Analyses: [
      "Explique la baisse de taux de réponse",
      "Quels canaux performent le mieux ?",
      "Génère un résumé hebdomadaire",
    ],
  };
  return (
    base[label] ?? [
      "Que dois-je faire en priorité aujourd'hui ?",
      "Résume l'activité de la semaine",
      "Trouve 50 leads correspondant à mon ICP",
    ]
  );
}

export type Greeting = {
  salutation: string;

  pitch: string;

  slot: "morning" | "afternoon" | "evening" | "night";
};

export function getGreeting(name: string = "Utilisateur", date: Date = new Date()): Greeting {
  const h = date.getHours();

  if (h >= 5 && h < 12) {
    return {
      slot: "morning",
      salutation: `Bonjour ${name}`,
      pitch:
        "Je peux vous sortir la liste des prospects à appeler ce matin ou préparer un message de relance.",
    };
  }
  if (h >= 12 && h < 18) {
    return {
      slot: "afternoon",
      salutation: `Bonjour ${name}`,
      pitch:
        "Je peux trier les signaux reçus aujourd'hui ou rédiger la prochaine étape d'une séquence.",
    };
  }
  if (h >= 18 && h < 23) {
    return {
      slot: "evening",
      salutation: `Bonsoir ${name}`,
      pitch: "Je peux faire le point sur la journée et lister les comptes à relancer demain.",
    };
  }
  return {
    slot: "night",
    salutation: `Bonsoir ${name}`,
    pitch: "Je peux préparer vos listes et vos messages pour demain matin.",
  };
}

const rules: { test: RegExp; reply: (ctx: string) => string }[] = [
  {
    test: /séquence|sequence|cadence/i,
    reply: () =>
      "J'ai préparé une séquence en 5 étapes (J0 email, J2 LinkedIn, J4 relance courte, J7 appel, J11 breakup). Angle peer-to-peer, objets < 45 caractères. Je l'ajoute à vos séquences ?",
  },
  {
    test: /email|message|relance/i,
    reply: () =>
      "Voici une version plus courte : une accroche sur le signal détecté, une seule preuve chiffrée et une demande simple pour finir.",
  },
  {
    test: /cto|profil|icp|lead|prospect/i,
    reply: () =>
      "42 profils correspondent à ces critères, score moyen 8,4/10. 17 ont un signal actif (recrutement, levée, expansion). Je les trie par intent et lance l'enrichissement.",
  },
  {
    test: /levée|funding|financ/i,
    reply: () =>
      "18 comptes ont levé sur les 90 derniers jours. Le bon moment pour les contacter : 2 à 6 semaines après l'annonce. Je prépare la liste priorisée.",
  },
  {
    test: /analys|rapport|kpi|performance/i,
    reply: () =>
      "Sur 30 jours : 1 240 contacts touchés, 22,6 % d'ouverture, 6,1 % de réponse. Le canal appel surperforme de 2,3× sur les comptes > 200 salariés.",
  },
  {
    test: /workflow|automat/i,
    reply: () =>
      "Je peux décrire le workflow, mais son édition reste pilotée par l'IA dédiée au canvas. Voulez-vous que je résume les blocs actifs et leurs conditions ?",
  },
  {
    test: /résume|resume|synthès|synthes/i,
    reply: (ctx) =>
      `Synthèse de ${ctx} : 3 éléments demandent une action aujourd'hui, 2 signaux chauds à traiter avant 48 h, et 1 tâche en retard. Je détaille ?`,
  },
];

export function generateReply(
  prompt: string,
  ctx: string,
  attachments: AssistantAttachment[],
  fileContents: AssistantFileContent[] = [],
  knowledgeContext = "",
) {
  const contextNote = knowledgeContext.trim()
    ? " J'ai également reçu le contenu de votre bibliothèque de connaissances."
    : "";
  if (attachments.length > 0) {
    const images = attachments.filter((a) => a.kind === "image").length;
    const docs = attachments.filter((a) => a.kind === "document").length;
    const contexts = attachments.filter((a) => a.kind === "context").length;

    const parts: string[] = [];
    if (images) parts.push(`${images} image${images > 1 ? "s" : ""}`);
    if (docs) parts.push(`${docs} document${docs > 1 ? "s" : ""}`);
    if (contexts) parts.push(`${contexts} contexte${contexts > 1 ? "s" : ""}`);

    const fileNote = fileContents.length
      ? ` Fichiers texte lus : ${fileContents.map((file) => file.name).join(", ")}.`
      : "";
    return `J'ai analysé ${parts.join(", ")}. J'en extrais les sociétés, contacts et montants pour les rapprocher de vos données ${ctx}. Je crée les fiches correspondantes ?${fileNote}${contextNote}`;
  }
  const rule = rules.find((r) => r.test.test(prompt));
  if (rule) return `${rule.reply(ctx)}${contextNote}`;
  return `Compris. Sur la page « ${ctx} », quel résultat cherchez-vous ? Je vous propose ensuite les premières actions à lancer.${contextNote}`;
}

export type TableAlign = "left" | "center" | "right";

export type MessageSegment =
  | { type: "text"; content: string }
  | { type: "code"; language: string; content: string }
  | { type: "table"; headers: string[]; rows: string[][]; align?: TableAlign[] }
  | { type: "questionnaire"; questions: QuestionnaireQuestion[] };

export type QuestionnaireQuestion = { q: string; options: string[]; multiple?: boolean };

/** Lit le JSON d'un bloc ```questionnaire. Renvoie null tant qu'il est incomplet ou invalide. */
export function parseQuestionnaire(raw: string): QuestionnaireQuestion[] | null {
  try {
    const data = JSON.parse(raw) as { questions?: unknown };
    if (!Array.isArray(data.questions)) return null;
    const out: QuestionnaireQuestion[] = [];
    for (const item of data.questions.slice(0, 6)) {
      const it = item as { q?: unknown; options?: unknown; multiple?: unknown };
      if (typeof it.q !== "string" || !it.q.trim()) continue;
      const options = Array.isArray(it.options)
        ? it.options.filter((o): o is string => typeof o === "string" && !!o.trim()).slice(0, 8)
        : [];
      out.push({ q: it.q.trim(), options, multiple: it.multiple === true });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

function splitTableRow(line: string): string[] {
  const t = line.trim();
  const inner = t.startsWith("|") ? t.slice(1) : t;
  const stripped = inner.endsWith("|") ? inner.slice(0, -1) : inner;
  return stripped.split("|").map((c) => c.trim());
}

function parseTableAlign(sep: string, cols: number): TableAlign[] {
  const cells = splitTableRow(sep);
  const out: TableAlign[] = [];
  for (let i = 0; i < cols; i++) {
    const c = cells[i] ?? "";
    const left = c.startsWith(":");
    const right = c.endsWith(":");
    if (left && right) out.push("center");
    else if (right) out.push("right");
    else out.push("left");
  }
  return out;
}

export function parseMessageSegments(text: string): MessageSegment[] {
  if (!text) return [];
  const lines = text.split("\n");
  const segments: MessageSegment[] = [];
  let buffer: string[] = [];
  let i = 0;

  const flushText = () => {
    if (!buffer.length) return;
    const joined = buffer.join("\n");
    if (joined.trim()) segments.push({ type: "text", content: joined });
    buffer = [];
  };

  while (i < lines.length) {
    const line = lines[i]!;

    const fence = /^```([\w+#-]*)\s*$/.exec(line);
    if (fence) {
      flushText();
      const lang = (fence[1] || "text").toLowerCase();
      i++;
      const code: string[] = [];
      while (i < lines.length && !/^```\s*$/.test(lines[i]!)) {
        code.push(lines[i]!);
        i++;
      }
      i++;
      if (lang === "questionnaire") {
        // Bloc en cours d'écriture ou invalide : on ne l'affiche pas en brut.
        const questions = parseQuestionnaire(code.join("\n"));
        if (questions) segments.push({ type: "questionnaire", questions });
        continue;
      }
      segments.push({ type: "code", language: lang, content: code.join("\n") });
      continue;
    }

    const next = lines[i + 1];
    if (
      line.includes("|") &&
      next &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(next)
    ) {
      flushText();
      const headers = splitTableRow(line);
      const align = parseTableAlign(next, headers.length);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.includes("|") && lines[i]!.trim() !== "") {
        rows.push(splitTableRow(lines[i]!));
        i++;
      }
      segments.push({ type: "table", headers, rows, align });
      continue;
    }

    buffer.push(line);
    i++;
  }
  flushText();
  return segments;
}

export type FeedbackValue = "up" | "down" | null;

export type FeedbackEntry = {
  hash: string;
  role: "user" | "agent";
  value: FeedbackValue;
  snippet: string;
  at: number;
};

const FEEDBACK_KEY = "lc.assistant.feedback.v1";

export function hashMessage(text: string, role: "user" | "agent"): string {
  const seed = `${role}:${text.trim()}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function loadFeedback(): FeedbackEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FEEDBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FeedbackEntry[]) : [];
  } catch {
    return [];
  }
}

export function persistFeedback(entry: FeedbackEntry): void {
  if (typeof window === "undefined") return;
  try {
    const all = loadFeedback().filter((e) => e.hash !== entry.hash);
    all.push(entry);
    const trimmed = all.slice(-500);
    window.localStorage.setItem(FEEDBACK_KEY, JSON.stringify(trimmed));
  } catch {}
}

export function getFeedbackValue(hash: string): FeedbackValue {
  const found = loadFeedback().find((e) => e.hash === hash);
  return found?.value ?? null;
}

export function getPersonalizationHint(): string {
  const entries = loadFeedback().filter((e) => e.role === "agent" && e.value !== null);
  if (entries.length < 5) return "";
  const ups = entries.filter((e) => e.value === "up").length;
  const downs = entries.filter((e) => e.value === "down").length;
  const ratio = ups / (ups + downs);
  if (ratio >= 0.75) return "L'utilisateur préfère des réponses concises et structurées.";
  if (ratio <= 0.3) return "L'utilisateur préfère des réponses plus détaillées et explicatives.";
  return "";
}

export type QuestionnaireAnswer = { picked: string[]; other: string };

/** Réponses d'un questionnaire en texte simple : numéro de la question, lettre de l'option. */
export function formatQuestionnaireAnswers(
  questions: QuestionnaireQuestion[],
  answers: QuestionnaireAnswer[],
): string {
  return questions
    .map((q, i) => {
      const a = answers[i] ?? { picked: [], other: "" };
      const letters = a.picked.map((o) => String.fromCharCode(65 + q.options.indexOf(o)));
      const other = a.other.trim();
      const labels = [...a.picked, ...(other && a.picked.length ? [other] : [])].join(" ; ");
      const reply = !a.picked.length
        ? `Réponse : ${other || "aucune"}`
        : `Réponse ${letters.join(", ")}${other ? " + autre" : ""} : ${labels}`;
      return `${i + 1}. ${q.q}\n${reply}`;
    })
    .join("\n\n");
}
