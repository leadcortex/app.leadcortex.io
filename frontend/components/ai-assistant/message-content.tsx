// frontend/components/ai-assistant/message-content.tsx

"use client";

import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, Check, Info, Lightbulb } from "@/components/icons";
import { CodeBlock } from "@/components/ui/code-block";
import { ScrollableTable } from "@/components/ui/scrollable-table";
import { cn } from "@/lib/core/utils";
import { Questionnaire } from "./questionnaire";
import { parseMessageSegments, type TableAlign } from "./assistant-engine";
import { parseTextBlocks, plain, type CalloutKind, type MdList } from "./markdown-blocks";

/** Gras, italique, code en ligne et liens [texte](https://…). */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(plain(text.slice(last, m.index)));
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
  if (last < text.length) out.push(plain(text.slice(last)));
  return out;
}

const CALLOUT_STYLE: Record<CalloutKind, { box: string; icon: string; Icon: typeof Info }> = {
  note: { box: "border-primary/30 bg-primary/10", icon: "text-primary", Icon: Info },
  tip: { box: "border-primary/30 bg-primary/10", icon: "text-primary", Icon: Lightbulb },
  warning: {
    box: "border-amber-500/40 bg-amber-500/10",
    icon: "text-amber-600 dark:text-amber-400",
    Icon: AlertTriangle,
  },
  important: {
    box: "border-destructive/40 bg-destructive/10",
    icon: "text-destructive",
    Icon: AlertCircle,
  },
};

const HEADING: Record<1 | 2 | 3 | 4, string> = {
  1: "mt-5 text-[1.35em] font-semibold",
  2: "mt-4 text-[1.2em] font-semibold",
  3: "mt-3 text-[1.08em] font-semibold",
  4: "mt-3 font-semibold",
};

function ListView({ list, depth = 0 }: { list: MdList; depth?: number }) {
  const Tag = list.ordered ? "ol" : "ul";
  const tasks = list.items.some((i) => i.checked !== undefined);
  return (
    <Tag
      {...(list.ordered && list.start !== 1 ? { start: list.start } : {})}
      className={cn(
        "space-y-1.5 marker:text-muted-foreground",
        depth > 0 && "mt-1.5",
        tasks ? "ml-0.5" : list.ordered ? "ml-5 list-decimal" : "ml-5 list-disc",
        !list.ordered && depth === 1 && "list-[circle]",
        !list.ordered && depth > 1 && "list-[square]",
      )}
    >
      {list.items.map((item, i) => (
        <li
          key={i}
          className={cn(item.checked !== undefined ? "flex list-none items-start gap-2" : "pl-0.5")}
        >
          {item.checked !== undefined ? (
            <>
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
            </>
          ) : (
            inline(item.text)
          )}
          {item.children.map((c, j) => (
            <ListView key={j} list={c} depth={depth + 1} />
          ))}
        </li>
      ))}
    </Tag>
  );
}

function TextSegment({ content }: { content: string }) {
  const blocks = parseTextBlocks(content);
  return (
    <div className="space-y-3 [&>:first-child]:mt-0">
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading": {
            const H = `h${Math.min(b.level + 1, 5)}` as "h2" | "h3" | "h4" | "h5";
            return (
              <H key={i} className={HEADING[b.level]}>
                {inline(b.text)}
              </H>
            );
          }
          case "hr":
            return <hr key={i} className="my-4 border-border" />;
          case "list":
            return <ListView key={i} list={b.list} />;
          case "quote": {
            if (!b.callout) {
              return (
                <blockquote
                  key={i}
                  className="border-l-2 border-primary/40 pl-3 text-muted-foreground"
                >
                  {inline(b.text)}
                </blockquote>
              );
            }
            const { box, icon, Icon } = CALLOUT_STYLE[b.callout];
            return (
              <aside key={i} className={cn("flex gap-2.5 rounded-xl border px-3 py-2.5", box)}>
                <Icon className={cn("mt-0.5 size-4 shrink-0", icon)} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-semibold">{b.title}</p>
                  {b.text && <p>{inline(b.text)}</p>}
                </div>
              </aside>
            );
          }
          default:
            return <p key={i}>{inline(b.text)}</p>;
        }
      })}
    </div>
  );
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
            return (
              <Questionnaire
                key={i}
                questions={s.questions}
                {...(onAnswer ? { onAnswer } : {})}
                {...(autoOpen === undefined ? {} : { autoOpen })}
              />
            );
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
