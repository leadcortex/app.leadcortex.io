// frontend/components/workflow/CodePreview.tsx

import { useMemo } from "react";
import { Code2 } from "@/components/icons";
import type { CodeLanguageId } from "@/lib/workflow/code-languages";
import { cn } from "@/lib/core/utils";
import { highlightLine } from "@/lib/ui/code-highlight";

export function CodePreview({
  code,
  language,
  height,
  placeholder,
  className,
  headerLabel,
  onEdit,
}: {
  code: string;
  language: CodeLanguageId;
  height: number;
  placeholder?: string;
  className?: string;
  headerLabel?: string;
  onEdit?: () => void;
}) {
  const lines = useMemo(() => (code ? code.replace(/\n$/, "").split("\n") : []), [code]);

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-md border border-border bg-surface/40 font-mono text-[11px] leading-[1.55] text-foreground",
        className,
      )}
      style={{ height }}
    >
      {(headerLabel || onEdit) && (
        <div className="flex shrink-0 items-center justify-between gap-1 border-b border-border bg-background/60 px-2 py-1">
          <span className="truncate text-[11px] text-muted-foreground">{headerLabel}</span>
          {onEdit && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-primary/20 px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/30"
            >
              <Code2 className="h-2.5 w-2.5" /> Éditer
            </button>
          )}
        </div>
      )}
      <div
        className="wf-code-scroll scrollbar-compact min-h-0 flex-1 overflow-auto"
        onWheel={(e) => e.stopPropagation()}
      >
        {lines.length === 0 ? (
          <p className="px-2 py-1.5 italic text-muted-foreground">
            {placeholder ?? "Aucun code. Ouvrez l'éditeur."}
          </p>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="align-top">
                  <td className="sticky left-0 select-none bg-surface/80 pl-2 pr-2 text-right tabular-nums text-muted-foreground/60 backdrop-blur">
                    {i + 1}
                  </td>
                  <td className="whitespace-pre pr-2">
                    {highlightLine(line, language).map((t, j) => (
                      <span key={j} className={t.cls || undefined}>
                        {t.text}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
