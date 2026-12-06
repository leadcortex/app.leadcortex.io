// frontend/components/ai-assistant/questionnaire.tsx

"use client";

import { useState } from "react";
import { Check } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import type { QuestionnaireQuestion } from "./assistant-engine";

type Answer = { picked: string[]; other: string };

/** Formulaire affiché à la place des questions de l'IA : choix proposés + champ libre. */
export function Questionnaire({
  questions,
  onAnswer,
}: {
  questions: QuestionnaireQuestion[];
  /** Absent : questionnaire ancien ou en cours de réponse, affiché en lecture seule. */
  onAnswer?: (text: string) => void;
}) {
  const [answers, setAnswers] = useState<Answer[]>(() =>
    questions.map(() => ({ picked: [], other: "" })),
  );
  const [sent, setSent] = useState(false);
  const readOnly = !onAnswer || sent;

  const update = (i: number, patch: Partial<Answer>) =>
    setAnswers((prev) => prev.map((a, k) => (k === i ? { ...a, ...patch } : a)));

  const toggle = (i: number, option: string, multiple: boolean) => {
    const cur = answers[i]!.picked;
    const picked = cur.includes(option)
      ? cur.filter((o) => o !== option)
      : multiple
        ? [...cur, option]
        : [option];
    update(i, { picked });
  };

  const valueOf = (a: Answer) => [...a.picked, a.other.trim()].filter(Boolean).join(", ");
  const canSend = answers.some((a) => valueOf(a));

  const submit = () => {
    if (!onAnswer || !canSend) return;
    const lines = questions.map((q, i) => `${q.q} ${valueOf(answers[i]!) || "(pas de préférence)"}`);
    setSent(true);
    onAnswer(lines.join("\n"));
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-background p-4">
      {questions.map((q, i) => (
        <fieldset key={i} disabled={readOnly} className="min-w-0 space-y-2">
          <legend className="text-[13px] font-medium text-foreground">{q.q}</legend>
          {q.options.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {q.options.map((o) => {
                const on = answers[i]!.picked.includes(o);
                return (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(i, o, !!q.multiple)}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-[13px] transition-colors",
                      on
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border text-muted-foreground hover:bg-surface",
                      readOnly && "cursor-default",
                    )}
                  >
                    {on && <Check className="size-3.5 text-primary" />}
                    {o}
                  </button>
                );
              })}
            </div>
          )}
          {!readOnly && (
            <input
              type="text"
              value={answers[i]!.other}
              onChange={(e) => update(i, { other: e.target.value })}
              placeholder="Autre réponse"
              maxLength={300}
              className="h-11 w-full rounded-xl border border-border bg-background px-3 text-[13px] outline-none focus-visible:border-primary"
            />
          )}
          {readOnly && valueOf(answers[i]!) && (
            <p className="text-[12px] text-muted-foreground">{valueOf(answers[i]!)}</p>
          )}
        </fieldset>
      ))}
      {onAnswer && !sent && (
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          className="h-11 w-full rounded-xl bg-primary text-[13px] font-medium text-primary-foreground transition-opacity disabled:opacity-40"
        >
          Envoyer mes réponses
        </button>
      )}
    </div>
  );
}
