// frontend/components/sequences/sequence-form.tsx
// Formulaire de séquence (création et modification), branché sur le serveur.

import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  createSequence,
  generateAndSaveSequence,
  updateSequence,
} from "@server/sequences/sequences.functions";
import type { SequenceRecord, SequenceStatus } from "@server/sequences/sequences.schema";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Loader2, Plus, Sparkles, Trash2 } from "@/components/icons";
import { FORM_INPUT_CLASS as inputCls, FormField as Field } from "@/components/common/form-kit";
import { errorText, useRefreshSequences } from "@/hooks/use-sequences";
import { SequenceSendNotice } from "./send-notice";

export const VARIABLES = ["prenom", "nom", "entreprise", "poste", "signature"] as const;

type StepType = "email" | "linkedin" | "call";
type Draft = { key: string; type: StepType; delayDays: number; subject: string; body: string };

const TYPE_LABEL: Record<StepType, string> = {
  email: "Email",
  linkedin: "LinkedIn",
  call: "Appel",
};
const STATUS_LABEL: Partial<Record<SequenceStatus, string>> = {
  draft: "Brouillon",
  active: "Active",
  paused: "En pause",
};

let counter = 0;
const newKey = () => `s${++counter}`;
const blank = (delayDays = 0): Draft => ({
  key: newKey(),
  type: "email",
  delayDays,
  subject: "",
  body: "",
});

export function SequenceForm({ existing }: { existing?: SequenceRecord }) {
  const navigate = useNavigate();
  const refresh = useRefreshSequences();
  const [name, setName] = useState(existing?.name ?? "");
  const [goal, setGoal] = useState(existing?.goal ?? "");
  const [status, setStatus] = useState<SequenceStatus>(existing?.status ?? "draft");
  const [steps, setSteps] = useState<Draft[]>(
    existing?.steps.map((s) => ({ ...s, key: newKey() })) ?? [blank()],
  );
  const [saving, setSaving] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [aiNote, setAiNote] = useState("");

  // Dernier champ texte actif : les variables s'y insèrent à l'endroit du curseur.
  const focused = useRef<{
    key: string;
    field: "subject" | "body";
    el: HTMLInputElement | HTMLTextAreaElement;
  } | null>(null);

  const patchStep = (key: string, patch: Partial<Draft>) =>
    setSteps((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const insertVariable = (variable: string) => {
    const target = focused.current;
    const token = `{{${variable}}}`;
    if (!target) {
      const last = steps[steps.length - 1]!;
      patchStep(last.key, { body: last.body + token });
      return;
    }
    const { key, field, el } = target;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const value = el.value.slice(0, start) + token + el.value.slice(end);
    patchStep(key, { [field]: value });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const generate = async () => {
    setGenerating(true);
    setAiNote("");
    try {
      const res = await generateAndSaveSequence({ data: { prompt: prompt.trim() } });
      await refresh();
      if (res.source === "fallback") {
        setAiNote(res.message ?? "L'IA n'a pas répondu : un modèle de base a été enregistré.");
        toast.warning("Modèle de base enregistré");
      } else {
        toast.success("Brouillon généré");
      }
      navigate({ to: "/app/sequences/$id/edit", params: { id: res.sequence.id } });
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setGenerating(false);
    }
  };

  const valid =
    name.trim() !== "" &&
    steps.every((s) => s.body.trim() !== "" && (s.type !== "email" || s.subject.trim() !== ""));

  const save = async () => {
    setSaving(true);
    const payload = {
      name,
      goal,
      status,
      steps: steps.map(({ type, delayDays, subject, body }) => ({
        type,
        delayDays,
        subject: type === "email" ? subject : "",
        body,
      })),
    };
    try {
      const saved = existing
        ? await updateSequence({ data: { id: existing.id, patch: payload } })
        : await createSequence({ data: payload });
      await refresh();
      toast.success(existing ? "Séquence enregistrée" : "Séquence créée");
      navigate({ to: "/app/sequences/$id", params: { id: saved.id } });
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 pb-16">
      <div>
        <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/app/sequences" })}>
          <ArrowLeft /> Séquences
        </Button>
      </div>
      <PageHeader
        eyebrow="Engager"
        title={existing ? "Modifier la séquence." : "Nouvelle séquence."}
      />

      {!existing && (
        <section className="space-y-3 rounded-2xl border border-border p-4">
          <Field label="Faire générer un brouillon" htmlFor="seq-prompt">
            <Textarea
              id="seq-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ex. Relancer des dirigeants d'agences web à Lyon, ton direct, 4 étapes."
              rows={3}
              maxLength={2000}
            />
          </Field>
          <Button
            variant="outline"
            onClick={generate}
            disabled={generating || prompt.trim().length < 3}
          >
            {generating ? <Loader2 className="animate-spin" /> : <Sparkles />} Générer
          </Button>
          {aiNote && <p className="text-sm text-muted-foreground">{aiNote}</p>}
        </section>
      )}

      <section className="space-y-4">
        <Field label="Nom" required htmlFor="seq-name">
          <input
            id="seq-name"
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
          />
        </Field>
        <Field label="Objectif" htmlFor="seq-goal">
          <input
            id="seq-goal"
            className={inputCls}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={500}
            placeholder="Obtenir un rendez-vous de 20 minutes"
          />
        </Field>
        {existing && (
          <Field label="Statut" htmlFor="seq-status">
            <select
              id="seq-status"
              className={inputCls}
              value={status}
              onChange={(e) => setStatus(e.target.value as SequenceStatus)}
            >
              {/* Activation seulement par le bouton confirmé de la fiche (les envois partent). */}
              {(Object.keys(STATUS_LABEL) as SequenceStatus[])
                .filter((s) => s !== "active" || existing.status === "active")
                .map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              {status === "archived" && <option value="archived">Archivée</option>}
            </select>
          </Field>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 text-base font-semibold">Étapes</h2>
          <span className="text-[13px] text-muted-foreground">Insérer :</span>
          {VARIABLES.map((v) => (
            <button
              key={v}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertVariable(v)}
              className="rounded-md border border-border px-2 py-1 font-mono text-xs hover:bg-surface"
            >
              {`{{${v}}}`}
            </button>
          ))}
        </div>

        {steps.map((step, i) => (
          <div key={step.key} className="space-y-3 rounded-2xl border border-border p-4">
            <div className="flex flex-wrap items-end gap-3">
              <span className="pb-3 text-sm font-medium tabular-nums">{i + 1}</span>
              <Field label="Canal" htmlFor={`type-${step.key}`}>
                <select
                  id={`type-${step.key}`}
                  className={inputCls}
                  value={step.type}
                  onChange={(e) => patchStep(step.key, { type: e.target.value as StepType })}
                >
                  {(Object.keys(TYPE_LABEL) as StepType[]).map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Jour (depuis l'inscription)" htmlFor={`delay-${step.key}`}>
                <input
                  id={`delay-${step.key}`}
                  type="number"
                  min={0}
                  max={365}
                  className={`${inputCls} w-28 tabular-nums`}
                  value={step.delayDays}
                  onChange={(e) =>
                    patchStep(step.key, {
                      delayDays: Math.max(
                        0,
                        Math.min(365, Math.trunc(Number(e.target.value) || 0)),
                      ),
                    })
                  }
                />
              </Field>
              {steps.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="mb-1 ml-auto"
                  aria-label={`Retirer l'étape ${i + 1}`}
                  onClick={() => setSteps((xs) => xs.filter((x) => x.key !== step.key))}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            {step.type === "email" && (
              <Field label="Objet" required htmlFor={`subject-${step.key}`}>
                <input
                  id={`subject-${step.key}`}
                  className={inputCls}
                  value={step.subject}
                  maxLength={200}
                  onChange={(e) => patchStep(step.key, { subject: e.target.value })}
                  onFocus={(e) =>
                    (focused.current = { key: step.key, field: "subject", el: e.currentTarget })
                  }
                />
              </Field>
            )}
            <Field label="Message" required htmlFor={`body-${step.key}`}>
              <Textarea
                id={`body-${step.key}`}
                rows={5}
                value={step.body}
                maxLength={5000}
                onChange={(e) => patchStep(step.key, { body: e.target.value })}
                onFocus={(e) =>
                  (focused.current = { key: step.key, field: "body", el: e.currentTarget })
                }
              />
            </Field>
          </div>
        ))}

        {steps.length < 12 && (
          <Button
            variant="outline"
            onClick={() =>
              setSteps((xs) => [
                ...xs,
                blank(Math.min(365, (xs[xs.length - 1]?.delayDays ?? 0) + 3)),
              ])
            }
          >
            <Plus /> Ajouter une étape
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          Les jours doivent aller croissant. Une variable absente d'une fiche bloque l'inscription
          de ce prospect.
        </p>
      </section>

      {existing && (
        <SequenceSendNotice sequenceId={existing.id} active={existing.status === "active"} />
      )}

      <div className="flex gap-3">
        <Button onClick={save} disabled={!valid || saving}>
          {saving && <Loader2 className="animate-spin" />} Enregistrer
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            navigate(
              existing
                ? { to: "/app/sequences/$id", params: { id: existing.id } }
                : { to: "/app/sequences" },
            )
          }
        >
          Annuler
        </Button>
      </div>
    </div>
  );
}
