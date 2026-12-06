// frontend/components/ai-assistant/message-content.tsx

"use client";

import type { ReactNode } from "react";
import { Check } from "@/components/icons";
import { CodeBlock } from "@/components/ui/code-block";
import { ScrollableTable } from "@/components/ui/scrollable-table";
import { cn } from "@/lib/core/utils";
import { Questionnaire } from "./questionnaire";
import { parseMessageSegments, type TableAlign } from "./assistant-engine";

/** Gras, italique, code en ligne et liens [texte](https://…). */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`"))
      out.push(
        <code
          key={k++}
          className="rounded bg-secondary/70 px-1 py-0.5 font-mono text-[0.85em] text-foreground"
        >
          {tok.slice(1, -1)}
        </code>,
      );
    else if (tok.startsWith("[")) {
      const label = tok.slice(1, tok.indexOf("]"));
      const href = tok.slice(tok.indexOf("(") + 1, -1);
      out.push(
        <a
          key={k++}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline-offset-2 hover:underline"
        >
          {label}
        </a>,
      );
    } else out.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type ListItem = { text: string; checked?: boolean };

function TextSegment({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: ListItem[] } | null = null;
  let quote: string[] = [];
  let para: string[] = [];

  const flushPara = () => {
    if (!para.length) return;
    const joined = para.join(" ");
    if (joined.trim()) blocks.push(<p key={`p${blocks.length}`}>{inline(joined)}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const { ordered, items } = list;
    const isTasks = items.some((i) => i.checked !== undefined);
    const Tag = ordered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`l${blocks.length}`}
        className={cn(
          "space-y-1",
          isTasks ? "ml-0.5" : ordered ? "ml-5 list-decimal" : "ml-4 list-disc",
          "marker:text-muted-foreground",
        )}
      >
        {items.map((item, i) =>
          item.checked !== undefined ? (
            <li key={i} className="flex list-none items-start gap-2">
              <span
                className={cn(
                  "mt-[3px] grid size-4 shrink-0 place-items-center rounded border",
                  item.checked
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background",
                )}
                aria-label={item.checked ? "Fait" : "À faire"}
              >
                {item.checked && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className={cn(item.checked && "text-muted-foreground line-through")}>
                {inline(item.text)}
              </span>
            </li>
          ) : (
            <li key={i} className="pl-0.5">
              {inline(item.text)}
            </li>
          ),
        )}
      </Tag>,
    );
    list = null;
  };
  const flushQuote = () => {
    if (!quote.length) return;
    blocks.push(
      <blockquote
        key={`q${blocks.length}`}
        className="border-l-2 border-primary/40 pl-3 text-muted-foreground"
      >
        {inline(quote.join(" "))}
      </blockquote>,
    );
    quote = [];
  };
  const flushAll = () => {
    flushList();
    flushQuote();
    flushPara();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const task = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);

    if (task || bullet || ordered) {
      flushPara();
      flushQuote();
      const isOrdered = Boolean(ordered && !bullet);
      if (list && list.ordered !== isOrdered) flushList();
      if (!list) list = { ordered: isOrdered, items: [] };
      list.items.push(
        task
          ? { text: task[2]!, checked: task[1]!.toLowerCase() === "x" }
          : { text: (ordered ?? bullet)![1]! },
      );
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushList();
      flushPara();
      quote.push(line.replace(/^\s*>\s?/, ""));
      continue;
    }
    if (!line.trim()) {
      flushAll();
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushAll();
      blocks.push(<hr key={`r${blocks.length}`} className="my-2 border-border" />);
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushAll();
      const level = heading[1]!.length;
      blocks.push(
        <p
          key={`h${blocks.length}`}
          role="heading"
          aria-level={level + 2}
          className={cn("mt-2 font-semibold", level === 1 ? "text-[15px]" : "text-[13.5px]")}
        >
          {inline(heading[2]!)}
        </p>,
      );
      continue;
    }
    flushList();
    flushQuote();
    para.push(line);
  }
  flushAll();
  return <div className="space-y-2">{blocks}</div>;
}

export function MessageContent({
  text,
  className,
  onAnswer,
  autoOpen,
}: {
  text: string;
  className?: string;
  onAnswer?: (text: string) => void;
  autoOpen?: boolean;
}) {
  const segments = parseMessageSegments(text);

  return (
    <div className={cn("min-w-0 space-y-2 [overflow-wrap:anywhere]", className)}>
      {segments.map((s, i) => {
        switch (s.type) {
          case "code":
            return <CodeBlock key={i} code={s.content} language={s.language} />;
          case "questionnaire":
            return <Questionnaire
                key={i}
                questions={s.questions}
                {...(onAnswer ? { onAnswer } : {})}
                {...(autoOpen === undefined ? {} : { autoOpen })}
              />;
          case "table":
            return (
              <ScrollableTable
                key={i}
                headers={s.headers}
                rows={s.rows}
                align={s.align as TableAlign[] | undefined}
              />
            );
          case "text":
          default:
            return <TextSegment key={i} content={s.content} />;
        }
      })}
    </div>
  );
}
