// frontend/components/ui/code-block.tsx
// Bloc de code du chat : sobre et clair, aux couleurs du thème (suit aussi le mode sombre).

"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { CopyButton } from "@/components/ui/copy-button";
import { highlightLine, normalizeLanguage } from "@/lib/ui/code-highlight";

const LANGUAGE_LABEL: Record<string, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  sql: "SQL",
  bash: "Terminal",
  json: "JSON",
  html: "HTML",
  css: "CSS",
  go: "Go",
  rust: "Rust",
};

export type CodeBlockProps = {
  code: string;
  language?: string;
  maxHeight?: number;
  className?: string;
  lineNumbers?: boolean;
  /** Nom de fichier affiché à la place du langage. */
  filename?: string;
};

const COLLAPSE_AFTER = 18;

export function CodeBlock({
  code,
  language = "text",
  maxHeight = 360,
  className,
  lineNumbers = true,
  filename,
}: CodeBlockProps) {
  const lines = useMemo(() => code.replace(/\n$/, "").split("\n"), [code]);
  const lang = normalizeLanguage(language);
  const label = filename ?? LANGUAGE_LABEL[lang] ?? (lang && lang !== "text" ? lang : "Code");
  const long = lines.length > COLLAPSE_AFTER;
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={cn(
        "not-prose my-2 overflow-hidden rounded-xl border border-border bg-surface/40 text-foreground",
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b border-border bg-background/60 px-3 py-1.5">
        <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{label}</span>
        <span className="text-[11px] tabular-nums text-muted-foreground/70">
          {lines.length} ligne{lines.length > 1 ? "s" : ""}
        </span>
        <CopyButton
          text={code}
          size="xs"
          variant="ghost"
          className="-mr-1 ml-auto text-muted-foreground hover:text-foreground"
          label="Copier le code"
          copiedLabel="Code copié"
        />
      </div>

      <div
        // Défilement horizontal seulement : la molette et le doigt font défiler la conversation.
        // Un long bloc replié est coupé (avec un fondu) et se déplie avec le bouton du bas.
        className={cn(
          "scroll-x-bar relative overflow-x-auto overflow-y-hidden overscroll-x-contain font-mono text-[12px] leading-[1.65]",
          long && !expanded && "[mask-image:linear-gradient(to_bottom,black_80%,transparent)]",
        )}
        style={{ maxHeight: long && !expanded ? `min(${maxHeight}px, 60vh)` : undefined }}
      >
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, i) => (
              <tr key={i} className="align-top">
                {lineNumbers && (
                  <td className="sticky left-0 w-px select-none bg-surface/80 py-px pl-3 pr-3 text-right tabular-nums text-muted-foreground/60 backdrop-blur">
                    {i + 1}
                  </td>
                )}
                <td className={cn("whitespace-pre py-px pr-4", !lineNumbers && "pl-3")}>
                  {highlightLine(line, lang).map((t, j) => (
                    <span key={j} className={t.cls || undefined}>
                      {t.text}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {long && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex w-full items-center justify-center gap-1.5 border-t border-border bg-background/60 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronDown
            className={cn("size-3.5 transition-transform duration-200", expanded && "rotate-180")}
          />
          {expanded ? "Réduire" : `Afficher les ${lines.length} lignes`}
        </button>
      )}
    </div>
  );
}
