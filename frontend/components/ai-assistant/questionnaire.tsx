// frontend/components/ai-assistant/questionnaire.tsx

"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "@/components/icons";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/core/utils";
import {
  formatQuestionnaireAnswers,
  type QuestionnaireAnswer,
  type QuestionnaireQuestion,
} from "./assistant-engine";

const letter = (i: number) => String.fromCharCode(65 + i);

/**
 * Questions de l'IA : une carte dans la conversation, et une fenêtre (feuille du bas sur
 * mobile) qui pose les questions une par une. À la fin, les réponses partent en texte simple.
 */
export function Questionnaire({
  questions,
  onAnswer,
  autoOpen = true,
}: {
  questions: QuestionnaireQuestion[];
  /** Absent : questionnaire ancien, affiché sans possibilité de répondre. */
  onAnswer?: (text: string) => void;
  /** Faux pour une conversation rechargée : la fenêtre ne s'ouvre pas toute seule. */
  autoOpen?: boolean;
}) {
  const [answers, setAnswers] = useState<QuestionnaireAnswer[]>(() =>
    questions.map(() => ({ picked: [], other: "" })),
  );
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [sent, setSent] = useState(false);
  const isMobile = useIsMobile();
  const anchor = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<Element | null>(null);
  // Dans le panneau de l'assistant (au-dessus de lui, sinon la feuille passe derrière).
  const inPanel = !!host;
  const Title = inPanel ? "h2" : DialogTitle;
  const Desc = inPanel ? "p" : DialogDescription;

  useEffect(() => {
    setHost(anchor.current?.closest("[data-assistant-panel]") ?? null);
    if (onAnswer && autoOpen) setOpen(true);
    // À l'arrivée du questionnaire seulement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = questions[step]!;
  const a = answers[step]!;
  const last = step === questions.length - 1;
  const hasValue = a.picked.length > 0 || a.other.trim() !== "";

  const update = (patch: Partial<QuestionnaireAnswer>) =>
    setAnswers((prev) => prev.map((x, k) => (k === step ? { ...x, ...patch } : x)));

  const toggle = (option: string) =>
    setAnswers((prev) =>
      prev.map((x, k) => {
        if (k !== step) return x;
        const picked = x.picked.includes(option)
          ? x.picked.filter((o) => o !== option)
          : q.multiple
            ? [...x.picked, option]
            : [option];
        return { ...x, picked };
      }),
    );

  const next = () => {
    if (!last) return setStep(step + 1);
    setSent(true);
    setOpen(false);
    onAnswer?.(formatQuestionnaireAnswers(questions, answers));
  };

  const body = (
    <>
          <div className="space-y-3">
            <div className="flex gap-1" aria-hidden>
              {questions.map((_, i) => (
                <span
                  key={i}
                  className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-border")}
                />
              ))}
            </div>
            <Desc className="text-[12px] text-muted-foreground tabular-nums">
              Question {step + 1} sur {questions.length}
            </Desc>
            <Title className="text-[16px] font-semibold leading-snug">{q.q}</Title>
            {q.multiple && (
              <p className="text-[12px] text-muted-foreground">Plusieurs choix possibles.</p>
            )}
          </div>

          <div className="space-y-2">
            {q.options.map((o, i) => {
              const on = a.picked.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(o)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-3 rounded-xl border px-3 text-left text-[14px] transition-colors",
                    on ? "border-primary bg-primary/10" : "border-border hover:bg-surface",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-md border text-[12px] font-medium",
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted-foreground",
                    )}
                  >
                    {on ? <Check className="size-3.5" /> : letter(i)}
                  </span>
                  <span className="min-w-0 flex-1">{o}</span>
                </button>
              );
            })}
            <input
              type="text"
              value={a.other}
              onChange={(e) => update({ other: e.target.value })}
              placeholder="Autre réponse"
              aria-label="Autre réponse"
              maxLength={300}
              className="h-11 w-full rounded-xl border border-border bg-background px-3 text-[14px] outline-none focus-visible:border-primary"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStep(step - 1)}
              disabled={step === 0}
              className="h-11 rounded-xl px-3 text-[13px] text-muted-foreground disabled:opacity-0"
            >
              Retour
            </button>
            <div className="flex gap-2">
              {!hasValue && (
                <button
                  type="button"
                  onClick={next}
                  className="h-11 rounded-xl px-3 text-[13px] text-muted-foreground"
                >
                  Passer
                </button>
              )}
              <button
                type="button"
                onClick={next}
                disabled={!hasValue}
                className="h-11 rounded-xl bg-primary px-4 text-[13px] font-medium text-primary-foreground disabled:opacity-40"
              >
                {last ? "Envoyer" : "Suivant"}
              </button>
            </div>
          </div>
    </>
  );

  const count = `${questions.length} question${questions.length > 1 ? "s" : ""}`;

  return (
    <>
      <div
        ref={anchor}
        className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-background p-3"
      >
        <p className="min-w-0 text-[13px] text-muted-foreground">
          {sent ? `Réponses envoyées · ${count}` : `Questions de l'assistant · ${count}`}
        </p>
        {onAnswer && !sent && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="h-9 shrink-0 rounded-xl bg-primary px-3 text-[13px] font-medium text-primary-foreground"
          >
            Répondre
          </button>
        )}
      </div>

      {open && host ? (
        // Fenêtre centrée dans le panneau de l'assistant (feuille du bas sur mobile).
        createPortal(
          <div
            className={cn(
              "absolute inset-0 z-50 flex justify-center bg-foreground/40",
              isMobile ? "items-end" : "items-center p-4",
            )}
            onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Questions de l'assistant"
              className={cn(
                "relative grid max-h-full w-full gap-5 overflow-y-auto border border-border bg-background p-5",
                isMobile ? "rounded-t-3xl pb-[max(env(safe-area-inset-bottom),1.25rem)]" : "max-w-sm rounded-3xl",
              )}
            >
              {body}
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setOpen(false)}
                className="absolute right-4 top-9 grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-surface"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>,
          host,
        )
      ) : (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="gap-5 sm:max-w-md">
            {body}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
