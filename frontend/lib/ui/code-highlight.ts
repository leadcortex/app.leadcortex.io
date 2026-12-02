// frontend/lib/ui/code-highlight.ts
// Coloration légère du code, partagée par le chat et les workflows.
// Les couleurs suivent le thème : sobres en clair, adaptées au vrai mode sombre du site.

const WORDS: Record<string, string> = {
  javascript:
    "const let var function return if else for while do switch case break continue class new await async import from export default try catch finally throw typeof instanceof of in null true false undefined this",
  typescript:
    "const let var function return if else for while do switch case break continue class new await async import from export default try catch finally throw typeof instanceof keyof of in type interface implements extends public private protected readonly enum as satisfies null true false undefined this",
  python:
    "def class return if elif else for while import from as try except finally with lambda None True False and or not in is pass raise yield async await global nonlocal",
  sql: "select from where group by order having limit offset insert into values update set delete join left right inner outer full on as and or not null is distinct count sum avg min max case when then else end create table alter drop index",
  bash: "if then else fi for in do done while case esac function return export local echo cd ls rm cp mv mkdir sudo npm pnpm yarn git docker curl",
  json: "true false null",
  html: "html head body div span a p img script style link meta class id href src",
  css: "important media import from to and not only root",
  go: "func package import return if else for range switch case break continue type struct interface map chan go defer var const nil true false",
  rust: "fn let mut pub use mod impl struct enum trait match if else for while loop return self Self true false None Some Ok Err",
};

const ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  postgres: "sql",
  postgresql: "sql",
  mysql: "sql",
  yml: "json",
  yaml: "json",
  rs: "rust",
  golang: "go",
};

const KEYWORDS = new Map(
  Object.entries(WORDS).map(([lang, list]) => [lang, new Set(list.split(" "))]),
);

export const CODE_TOKEN_CLASS = {
  comment: "italic text-muted-foreground",
  string: "text-emerald-700 dark:text-emerald-300",
  number: "text-amber-700 dark:text-amber-300",
  keyword: "font-medium text-primary",
} as const;

export type CodeToken = { text: string; cls: string };

const RE_TOKEN =
  /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|--[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)/g;

export function normalizeLanguage(language?: string): string {
  const l = (language ?? "").toLowerCase().trim();
  return ALIASES[l] ?? l;
}

/** Découpe une ligne en morceaux colorés. Les `#` ne sont des commentaires qu'en Python et Bash. */
export function highlightLine(line: string, language?: string): CodeToken[] {
  const lang = normalizeLanguage(language);
  const keywords = KEYWORDS.get(lang) ?? KEYWORDS.get("javascript")!;
  const hashComments = lang === "python" || lang === "bash";
  const dashComments = lang === "sql";
  const out: CodeToken[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  RE_TOKEN.lastIndex = 0;
  while ((m = RE_TOKEN.exec(line))) {
    const [raw, comment, str, num, word] = m;
    const isComment =
      comment &&
      ((comment.startsWith("#") && hashComments) ||
        (comment.startsWith("--") && dashComments) ||
        comment.startsWith("//") ||
        comment.startsWith("/*"));
    if (comment && !isComment) continue;
    if (m.index > last) out.push({ text: line.slice(last, m.index), cls: "" });
    if (isComment) out.push({ text: raw, cls: CODE_TOKEN_CLASS.comment });
    else if (str) out.push({ text: raw, cls: CODE_TOKEN_CLASS.string });
    else if (num) out.push({ text: raw, cls: CODE_TOKEN_CLASS.number });
    else if (word && keywords.has(lang === "sql" ? word.toLowerCase() : word))
      out.push({ text: raw, cls: CODE_TOKEN_CLASS.keyword });
    else out.push({ text: raw, cls: "" });
    last = m.index + raw.length;
  }
  if (last < line.length) out.push({ text: line.slice(last), cls: "" });
  return out;
}
