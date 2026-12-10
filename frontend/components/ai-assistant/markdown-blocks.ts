// frontend/components/ai-assistant/markdown-blocks.ts
// Analyse d'un segment de texte Markdown en blocs (titres, listes imbriquées, citations, encadrés).

export type CalloutKind = "note" | "tip" | "warning" | "important";

export type MdItem = { text: string; checked?: boolean; children: MdList[] };
export type MdList = { ordered: boolean; start: number; items: MdItem[] };
export type MdBlock =
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "hr" }
  | { type: "para"; text: string }
  | { type: "quote"; text: string; callout?: CalloutKind; title?: string }
  | { type: "list"; list: MdList };

const CALLOUT_TAG: Record<string, CalloutKind> = {
  note: "note",
  info: "note",
  tip: "tip",
  warning: "warning",
  caution: "warning",
  important: "important",
};
const CALLOUT_LABEL: Record<string, CalloutKind> = {
  note: "note",
  astuce: "tip",
  conseil: "tip",
  tip: "tip",
  attention: "warning",
  avertissement: "warning",
  warning: "warning",
  important: "important",
};
export const CALLOUT_TITLE: Record<CalloutKind, string> = {
  note: "Note",
  tip: "Astuce",
  warning: "Attention",
  important: "Important",
};

const ITEM = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;

/** Espaces multiples réduits, « ** » orphelins retirés. */
export function tidy(text: string): string {
  return text.replace(/[ \t]{2,}/g, " ").trim();
}

function quoteBlock(lines: string[]): MdBlock {
  const first = lines[0] ?? "";
  const tag = /^\[!(\w+)\]\s*(.*)$/.exec(first);
  const kindFromTag = tag ? CALLOUT_TAG[tag[1]!.toLowerCase()] : undefined;
  if (tag && kindFromTag) {
    return {
      type: "quote",
      callout: kindFromTag,
      title: CALLOUT_TITLE[kindFromTag],
      text: tidy([tag[2]!, ...lines.slice(1)].join(" ")),
    };
  }
  const label = /^\*\*([A-Za-zéèÀ-ÿ]+)\s*:?\s*\*\*\s*:?\s*(.*)$/.exec(first);
  const kindFromLabel = label ? CALLOUT_LABEL[label[1]!.toLowerCase()] : undefined;
  if (label && kindFromLabel) {
    return {
      type: "quote",
      callout: kindFromLabel,
      title: label[1]!,
      text: tidy([label[2]!, ...lines.slice(1)].join(" ")),
    };
  }
  return { type: "quote", text: tidy(lines.join(" ")) };
}

export function parseTextBlocks(content: string): MdBlock[] {
  const lines = content.replace(/\t/g, "    ").split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];
  let quote: string[] = [];
  let root: MdList | null = null;
  let stack: { indent: number; list: MdList }[] = [];

  const flushPara = () => {
    const t = tidy(para.join(" "));
    if (t) blocks.push({ type: "para", text: t });
    para = [];
  };
  const flushQuote = () => {
    if (quote.length) blocks.push(quoteBlock(quote));
    quote = [];
  };
  const flushList = () => {
    if (root) blocks.push({ type: "list", list: root });
    root = null;
    stack = [];
  };
  const flushAll = () => {
    flushList();
    flushQuote();
    flushPara();
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]!.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      // Une ligne vide entre deux puces ne coupe pas la liste.
      if (root) {
        const next = lines.slice(idx + 1).find((l) => l.trim());
        if (next && ITEM.test(next)) continue;
      }
      flushAll();
      continue;
    }
    if (/^#{1,6}$/.test(trimmed)) continue; // « # » seul
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushAll();
      blocks.push({ type: "hr" });
      continue;
    }
    const heading = /^#{1,6}\s+/.exec(trimmed);
    if (heading) {
      flushAll();
      const text = tidy(trimmed.slice(heading[0].length).replace(/\s#+$/, ""));
      const level = Math.min(trimmed.indexOf(" "), 4) as 1 | 2 | 3 | 4;
      if (text) blocks.push({ type: "heading", level, text });
      continue;
    }
    if (/^\s*>/.test(line)) {
      flushList();
      flushPara();
      quote.push(line.replace(/^\s*>\s?/, ""));
      continue;
    }
    const m = ITEM.exec(line);
    if (m && !/^\*\*/.test(trimmed)) {
      flushPara();
      flushQuote();
      const indent = m[1]!.length;
      const marker = m[2]!;
      const ordered = /\d/.test(marker);
      let text = m[3]!;
      let checked: boolean | undefined;
      const task = /^\[( |x|X)\]\s+(.*)$/.exec(text);
      if (task) {
        checked = task[1]!.toLowerCase() === "x";
        text = task[2]!;
      }
      const item: MdItem = {
        text: tidy(text),
        children: [],
        ...(checked === undefined ? {} : { checked }),
      };
      const fresh = (): MdList => ({
        ordered,
        start: ordered ? parseInt(marker, 10) : 1,
        items: [],
      });
      if (!root || !stack.length) {
        root = fresh();
        stack = [{ indent, list: root }];
      } else {
        while (stack.length > 1 && indent < stack[stack.length - 1]!.indent) stack.pop();
        const top = stack[stack.length - 1]!;
        if (indent > top.indent && top.list.items.length) {
          const child = fresh();
          top.list.items[top.list.items.length - 1]!.children.push(child);
          stack.push({ indent, list: child });
        } else if (stack.length === 1 && top.list.ordered !== ordered) {
          flushList();
          root = fresh();
          stack = [{ indent, list: root }];
        }
      }
      stack[stack.length - 1]!.list.items.push(item);
      continue;
    }
    // Suite d'une puce (ligne indentée) : rattachée à la dernière puce.
    if (root && /^\s{2,}/.test(line)) {
      const items = stack[stack.length - 1]!.list.items;
      const last = items[items.length - 1];
      if (last) {
        last.text = tidy(`${last.text} ${trimmed}`);
        continue;
      }
    }
    flushList();
    flushQuote();
    para.push(trimmed);
  }
  flushAll();
  return blocks;
}

/** Retire les « ** » restés ouverts (le gras fermé est traité avant). */
export const plain = (t: string) => t.replace(/\*\*/g, "");
