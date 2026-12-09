// frontend/components/sequences/sequence-form.tsx
// Formulaire de séquence, utilisé pour la création et pour la modification.

import { useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  Plus,
  Trash2,
  GripVertical,
  Mail,
  Phone,
  Linkedin,
  Sparkles,
  Clock,
  Globe,
} from "@/components/icons";
import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import {
  useAppStore,
  DEFAULT_SEQUENCE_SETTINGS,
  type Sequence,
  type SequenceSettings,
} from "@/lib/state/store";
import { CustomSelect } from "@/components/common/custom-select";
import { SearchSelect } from "@/components/common/search-select";
import { Switch } from "@/components/ui/switch";
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import { generateSequence } from "@/lib/ai/sequence.functions";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import {
  FORM_INPUT_CLASS as inputCls,
  FormField as Field,
  FormFooter,
  OptionalSection,
} from "@/components/common/form-kit";
import { cn } from "@/lib/core/utils";

type Step = {
  id: string;
  type: "email" | "linkedin" | "call";
  content: string;
  subject?: string;
  delay: number;
};

const CHANNELS = [
  { value: "email", label: "Email", icon: Mail },
  { value: "linkedin", label: "LinkedIn", icon: Linkedin },
  { value: "call", label: "Appel", icon: Phone },
] as const;

const CHANNEL = Object.fromEntries(CHANNELS.map((c) => [c.value, c])) as Record<
  Step["type"],
  (typeof CHANNELS)[number]
>;

const DELAYS = [0, 1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30];
// Heures proposées pour la fenêtre d'envoi, de 6 h à 22 h par demi-heure.
const TIMES = Array.from({ length: 33 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 === 0 ? "00" : "30"}`;
});
const formatTime = (t: string) => {
  const [h, m] = t.split(":");
  return `${Number(h)} h${m && m !== "00" ? ` ${m}` : ""}`;
};
const timeOptions = (current: string) =>
  (TIMES.includes(current) ? TIMES : [...TIMES, current].sort()).map((t) => ({
    value: t,
    label: formatTime(t),
  }));
const TIMEZONES = [
  { value: "Europe/Paris", label: "Paris", description: "France, Belgique, Suisse" },
  { value: "Europe/London", label: "Londres", description: "Royaume-Uni, Irlande, Portugal" },
  { value: "America/New_York", label: "New York", description: "Côte est des États-Unis" },
  { value: "America/Montreal", label: "Montréal", description: "Québec" },
  { value: "Asia/Singapore", label: "Singapour", description: "Asie du Sud-Est" },
];
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const TONES = [
  { value: "direct", label: "Direct" },
  { value: "consultatif", label: "Consultatif" },
  { value: "chaleureux", label: "Chaleureux" },
  { value: "technique", label: "Technique" },
];
const OBJECTIVES = [
  "Prise de rendez-vous",
  "Démonstration produit",
  "Réactivation",
  "Événement / webinar",
  "Recrutement",
].map((o) => ({ value: o, label: o }));

const dayLabel = (d: number) => (d === 0 ? "J0" : `J+${d}`);
const isIncomplete = (s: Step) => !s.content.trim() || (s.type === "email" && !s.subject?.trim());

function newStep(type: Step["type"], delay: number): Step {
  return { id: crypto.randomUUID(), type, content: "", subject: "", delay };
}

export function SequenceForm({ existing }: { existing?: Sequence }) {
  const navigate = useNavigate();
  const { addActivity, addSequence, updateSequence } = useAppStore();
  const editing = Boolean(existing);
  const backTo = () =>
    existing
      ? navigate({ to: "/app/sequences/$id", params: { id: existing.id } })
      : navigate({ to: "/app/sequences" });
  const runGenerate = useServerFn(generateSequence);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [objective, setObjective] = useState(existing?.objective ?? "Prise de rendez-vous");
  const [audience, setAudience] = useState(existing?.audience ?? "");
  const [tagsInput, setTagsInput] = useState((existing?.tags ?? []).join(", "));
  const [status, setStatus] = useState<"draft" | "active">(
    existing?.status === "active" ? "active" : "draft",
  );

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiTone, setAiTone] = useState("direct");
  const [aiStepCount, setAiStepCount] = useState(5);
  const [isGenerating, setIsGenerating] = useState(false);

  const [open, setOpen] = useState({ ai: false, target: false, sending: false });
  const toggle = (k: keyof typeof open) => setOpen((o) => ({ ...o, [k]: !o[k] }));

  const [settings, setSettings] = useState<SequenceSettings>({
    ...DEFAULT_SEQUENCE_SETTINGS,
    ...existing?.settings,
  });
  const [steps, setSteps] = useState<Step[]>(
    existing?.stepsDetail?.length
      ? existing.stepsDetail.map((s) => ({ ...s }))
      : [newStep("email", 0)],
  );

  const setSetting = <K extends keyof SequenceSettings>(key: K, value: SequenceSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const toggleDay = (day: string) =>
    setSettings((s) => ({
      ...s,
      sendDays: s.sendDays.includes(day)
        ? s.sendDays.filter((d) => d !== day)
        : [...s.sendDays, day],
    }));

  const addStep = (type: Step["type"]) =>
    setSteps((prev) => {
      const last = prev[prev.length - 1]?.delay ?? -3;
      const next = DELAYS.find((d) => d >= last + 3) ?? last + 3;
      return [...prev, newStep(type, prev.length === 0 ? 0 : next)];
    });

  const removeStep = (id: string) => {
    if (steps.length <= 1) {
      toast.error("La séquence doit contenir au moins une étape.");
      return;
    }
    setSteps((prev) => prev.filter((s) => s.id !== id));
  };

  const updateStep = <K extends keyof Step>(id: string, field: K, value: Step[K]) =>
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));

  const handleGenerate = async () => {
    if (!aiPrompt.trim()) {
      toast.error("Décrivez votre offre et votre cible pour générer la séquence.");
      return;
    }
    setIsGenerating(true);
    try {
      const res = await runGenerate({
        data: {
          prompt: aiPrompt.trim(),
          audience: audience.trim() || undefined,
          tone: aiTone,
          stepCount: aiStepCount,
        },
      });
      const gen = res.sequence;
      if (!name.trim()) setName(gen.name);
      if (!description.trim()) setDescription(gen.description);
      if (gen.objective) setObjective(gen.objective);
      if (!audience.trim()) setAudience(gen.audience);
      if (!tagsInput.trim()) setTagsInput(gen.tags.join(", "));
      setSteps(
        gen.steps.map((s) => ({
          id: crypto.randomUUID(),
          type: s.type,
          subject: s.subject,
          content: s.content,
          delay: s.delay,
        })),
      );
      if (res.source === "ai") {
        toast.success(`${gen.steps.length} étapes proposées`);
      } else {
        toast.warning(res.message || "IA indisponible : modèle par défaut appliqué.");
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "La génération IA a échoué.");
    } finally {
      setIsGenerating(false);
    }
  };

  const incomplete = steps.filter(isIncomplete).length;
  const missing = [
    !name.trim() && "nom",
    incomplete > 0 && `${incomplete} étape${incomplete > 1 ? "s" : ""} à compléter`,
    settings.sendDays.length === 0 && "jours d'envoi",
  ].filter(Boolean) as string[];

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;
    if (missing.length > 0) {
      toast.error(`Il manque : ${missing.join(", ")}`);
      if (settings.sendDays.length === 0) setOpen((o) => ({ ...o, sending: true }));
      return;
    }

    setIsSubmitting(true);
    try {
      const data = {
        name: name.trim(),
        description: description.trim(),
        objective,
        audience: audience.trim(),
        tags: tagsInput
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        status,
        stepsDetail: [...steps].sort((a, b) => a.delay - b.delay),
        settings,
      };
      if (existing) {
        // Une séquence en pause garde son statut si on ne la passe pas en Active.
        updateSequence(existing.id, {
          ...data,
          status:
            status === "active" ? "active" : existing.status === "paused" ? "paused" : "draft",
        });
        addActivity("Séquence modifiée", data.name);
        toast.success("Séquence enregistrée");
        navigate({ to: "/app/sequences/$id", params: { id: existing.id } });
      } else {
        addSequence(data);
        addActivity("Séquence créée", data.name);
        toast.success(`Séquence « ${data.name} » créée`);
        navigate({ to: "/app/sequences" });
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "La création a échoué.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => backTo();

  useKeyboardShortcuts([
    { key: "s", mod: true, allowInInput: true, handler: () => void handleSubmit() },
    { key: "enter", mod: true, allowInInput: true, handler: () => void handleSubmit() },
  ]);

  const onDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const items = Array.from(steps);
    const [moved] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, moved!);
    setSteps(items);
  };

  const durationDays = steps.reduce((max, s) => Math.max(max, s.delay), 0);

  return (
    <div className="mx-auto w-full max-w-[1100px] pb-10">
      <div className="mb-4">
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> {editing ? "Retour à la séquence" : "Séquences"}
        </button>
      </div>

      <PageHeader
        eyebrow={editing ? "Modifier la séquence" : "Nouvelle séquence"}
        title={editing ? (existing?.name ?? "") : "Créer une séquence."}
        description={
          editing
            ? "Les changements s'appliquent aux prochains envois."
            : "Un nom et une étape suffisent pour commencer."
        }
      />

      <form onSubmit={handleSubmit} noValidate autoComplete="off">
        <div className="mt-6 flex flex-wrap items-start gap-x-12 gap-y-8">
          <div className="min-w-0 flex-[999_1_34rem] space-y-8">
            <section className="section-atelier space-y-4 p-4 md:p-6">
              <h2 className="section-atelier__title text-base">L'essentiel</h2>
              <Field label="Nom de la séquence" required htmlFor="sq-name">
                <input
                  id="sq-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="CTO industrie, premier contact"
                  aria-required
                  autoFocus
                  className={inputCls}
                />
              </Field>
              <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                <Field label="Objectif">
                  <SearchSelect
                    className="[&>button]:h-11"
                    value={objective}
                    onChange={setObjective}
                    options={OBJECTIVES}
                    placeholder="Sélectionner ou créer"
                    searchPlaceholder="Rechercher ou créer un objectif"
                    title="Objectifs"
                    allowCustom
                  />
                </Field>
                <Field label="À la création">
                  <div
                    role="radiogroup"
                    className="grid h-11 grid-cols-2 gap-1 rounded-lg border border-border bg-background p-1"
                  >
                    {(
                      [
                        { v: "draft", l: "Brouillon" },
                        { v: "active", l: "Active" },
                      ] as const
                    ).map(({ v, l }) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={status === v}
                        onClick={() => setStatus(v)}
                        className={cn(
                          "rounded-md text-sm transition-colors",
                          status === v
                            ? "bg-foreground font-medium text-background"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>
            </section>

            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">Étapes</h2>
                  <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">
                    {steps.length} étape{steps.length > 1 ? "s" : ""}
                    {durationDays > 0 && ` sur ${durationDays} jour${durationDays > 1 ? "s" : ""}`}
                    {steps.length > 1 && " · glissez pour réordonner"}
                  </p>
                </div>
              </div>

              <DragDropContext onDragEnd={onDragEnd}>
                <Droppable droppableId="steps">
                  {(provided) => (
                    <ol {...provided.droppableProps} ref={provided.innerRef} className="relative">
                      <span
                        aria-hidden
                        className="absolute bottom-6 left-[1.125rem] top-6 w-px bg-border"
                      />
                      {steps.map((step, index) => {
                        const Channel = CHANNEL[step.type].icon;
                        const bad = isIncomplete(step);
                        return (
                          <Draggable key={step.id} draggableId={step.id} index={index}>
                            {(drag, snapshot) => (
                              <li
                                ref={drag.innerRef}
                                {...drag.draggableProps}
                                className="relative flex gap-4 pb-4 last:pb-0"
                              >
                                <span
                                  className={cn(
                                    "relative z-10 mt-3 grid size-9 shrink-0 place-items-center rounded-full border bg-background",
                                    bad
                                      ? "border-border text-muted-foreground"
                                      : "border-primary/40 text-primary",
                                  )}
                                >
                                  <Channel className="size-4" />
                                </span>

                                <div
                                  className={cn(
                                    "min-w-0 flex-1 space-y-3 rounded-xl border border-border bg-background p-4 transition-shadow",
                                    snapshot.isDragging && "shadow-float",
                                  )}
                                >
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      {...drag.dragHandleProps}
                                      className="-ml-1 cursor-grab text-muted-foreground active:cursor-grabbing"
                                      aria-label={`Déplacer l'étape ${index + 1}`}
                                    >
                                      <GripVertical className="size-4" />
                                    </span>
                                    <span className="text-sm font-medium">Étape {index + 1}</span>

                                    <div
                                      role="radiogroup"
                                      aria-label="Canal"
                                      className="ml-2 inline-flex rounded-lg border border-border p-0.5"
                                    >
                                      {CHANNELS.map((c) => {
                                        const Icon = c.icon;
                                        const on = step.type === c.value;
                                        return (
                                          <button
                                            key={c.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={on}
                                            onClick={() => updateStep(step.id, "type", c.value)}
                                            className={cn(
                                              "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs transition-colors",
                                              on
                                                ? "bg-surface font-medium text-foreground"
                                                : "text-muted-foreground hover:text-foreground",
                                            )}
                                          >
                                            <Icon className="size-3.5" />
                                            <span className="hidden sm:inline">{c.label}</span>
                                          </button>
                                        );
                                      })}
                                    </div>

                                    <div className="ml-auto flex items-center gap-1">
                                      <CustomSelect
                                        label="Jour"
                                        value={String(step.delay)}
                                        onChange={(v) => updateStep(step.id, "delay", Number(v))}
                                        options={DELAYS.map((d) => ({
                                          value: String(d),
                                          label: dayLabel(d),
                                        }))}
                                        variant="pill"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => removeStep(step.id)}
                                        aria-label={`Supprimer l'étape ${index + 1}`}
                                        title="Supprimer l'étape"
                                        className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                      >
                                        <Trash2 className="size-4" />
                                      </button>
                                    </div>
                                  </div>

                                  {step.type === "email" && (
                                    <input
                                      type="text"
                                      value={step.subject || ""}
                                      onChange={(e) =>
                                        updateStep(step.id, "subject", e.target.value)
                                      }
                                      placeholder="Objet de l'email"
                                      aria-label={`Objet de l'étape ${index + 1}`}
                                      className={inputCls}
                                    />
                                  )}
                                  <textarea
                                    value={step.content}
                                    onChange={(e) => updateStep(step.id, "content", e.target.value)}
                                    placeholder={
                                      step.type === "email"
                                        ? "Bonjour {prénom}, …"
                                        : step.type === "linkedin"
                                          ? "Message LinkedIn"
                                          : "Script d'appel ou points à aborder"
                                    }
                                    aria-label={`Texte de l'étape ${index + 1}`}
                                    rows={step.type === "call" ? 2 : 4}
                                    className={cn(inputCls, "h-auto resize-y py-2")}
                                  />
                                </div>
                              </li>
                            )}
                          </Draggable>
                        );
                      })}
                      {provided.placeholder}
                    </ol>
                  )}
                </Droppable>
              </DragDropContext>

              <div className="flex flex-wrap items-center gap-2 pl-[3.25rem]">
                <span className="text-xs text-muted-foreground">Ajouter :</span>
                {CHANNELS.map((c) => {
                  const Icon = c.icon;
                  return (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => addStep(c.value)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-border px-3 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      <Plus className="size-3.5" />
                      <Icon className="size-3.5" />
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="border-t border-border">
              <OptionalSection
                title="Brouillon avec l'IA"
                hint="Décrivez l'offre et la cible, l'IA propose les étapes"
                filled={aiPrompt.trim() ? 1 : 0}
                total={1}
                open={open.ai}
                onToggle={() => toggle("ai")}
              >
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  rows={3}
                  maxLength={2000}
                  aria-label="Description de l'offre et de la cible"
                  placeholder="Ex : plateforme de maintenance prédictive pour directeurs industriels d'ETI. Objectif : un audit de 30 minutes."
                  className={cn(inputCls, "h-auto resize-y py-2")}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <CustomSelect
                    label="Ton"
                    value={aiTone}
                    onChange={setAiTone}
                    options={TONES}
                    variant="pill"
                  />
                  <CustomSelect
                    label="Étapes"
                    value={String(aiStepCount)}
                    onChange={(v) => setAiStepCount(Number(v))}
                    options={[3, 4, 5, 6, 7].map((n) => ({
                      value: String(n),
                      label: `${n} étapes`,
                    }))}
                    variant="pill"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGenerate}
                    disabled={isGenerating}
                    className="ml-auto"
                  >
                    {isGenerating ? (
                      <>
                        <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        Rédaction…
                      </>
                    ) : (
                      <>
                        <Sparkles className="text-primary" /> Proposer les étapes
                      </>
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Remplace les étapes actuelles. Les champs déjà remplis sont gardés.
                </p>
              </OptionalSection>

              <OptionalSection
                title="Ciblage"
                hint="Description, audience, tags"
                filled={[description, audience, tagsInput].filter((v) => v.trim()).length}
                total={3}
                open={open.target}
                onToggle={() => toggle("target")}
              >
                <Field label="Description" htmlFor="sq-desc">
                  <textarea
                    id="sq-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    placeholder="À quoi sert cette séquence ?"
                    className={cn(inputCls, "h-auto resize-y py-2")}
                  />
                </Field>
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="Audience" htmlFor="sq-audience">
                    <input
                      id="sq-audience"
                      type="text"
                      value={audience}
                      onChange={(e) => setAudience(e.target.value)}
                      maxLength={200}
                      placeholder="CTO d'ETI industrielles"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Tags" htmlFor="sq-tags">
                    <input
                      id="sq-tags"
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="industrie, Q1"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </OptionalSection>

              <OptionalSection
                title="Envoi"
                hint="Jours, horaires, quota, suivi"
                filled={settings.sendDays.length > 0 ? 1 : 0}
                total={1}
                open={open.sending}
                onToggle={() => toggle("sending")}
              >
                <Field label="Jours d'envoi">
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((d) => {
                      const on = settings.sendDays.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleDay(d)}
                          className={cn(
                            "h-9 w-12 rounded-lg border text-sm transition-colors",
                            on
                              ? "border-transparent bg-foreground text-background"
                              : "border-border text-muted-foreground hover:bg-surface",
                          )}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                </Field>
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
                  <Field label="De" htmlFor="sq-start">
                    <CustomSelect
                      id="sq-start"
                      variant="field"
                      title="Début d'envoi"
                      icon={<Clock className="size-4" />}
                      value={settings.sendWindowStart}
                      onChange={(v) => setSetting("sendWindowStart", v)}
                      options={timeOptions(settings.sendWindowStart).filter(
                        (t) => t.value < settings.sendWindowEnd,
                      )}
                    />
                  </Field>
                  <Field label="À" htmlFor="sq-end">
                    <CustomSelect
                      id="sq-end"
                      variant="field"
                      title="Fin d'envoi"
                      icon={<Clock className="size-4" />}
                      value={settings.sendWindowEnd}
                      onChange={(v) => setSetting("sendWindowEnd", v)}
                      options={timeOptions(settings.sendWindowEnd).filter(
                        (t) => t.value > settings.sendWindowStart,
                      )}
                    />
                  </Field>
                  <Field label="Envois par jour" htmlFor="sq-limit">
                    <div className="relative">
                      <input
                        id="sq-limit"
                        type="text"
                        inputMode="numeric"
                        value={settings.dailyLimit}
                        onChange={(e) =>
                          setSetting(
                            "dailyLimit",
                            Math.min(500, Number(e.target.value.replace(/\D/g, "")) || 0),
                          )
                        }
                        className={cn(inputCls, "pr-16 tabular-nums")}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                        max 500
                      </span>
                    </div>
                  </Field>
                </div>
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="Fuseau horaire" htmlFor="sq-tz">
                    <CustomSelect
                      id="sq-tz"
                      variant="field"
                      title="Fuseau horaire"
                      icon={<Globe className="size-4" />}
                      value={settings.timezone}
                      onChange={(v) => setSetting("timezone", v)}
                      options={TIMEZONES}
                    />
                  </Field>
                  <Field label="Priorité" htmlFor="sq-priority">
                    <CustomSelect
                      id="sq-priority"
                      variant="field"
                      title="Priorité"
                      value={settings.priority}
                      onChange={(v) => setSetting("priority", v as SequenceSettings["priority"])}
                      options={[
                        { value: "low", label: "Basse" },
                        { value: "normal", label: "Normale" },
                        { value: "high", label: "Haute" },
                      ]}
                    />
                  </Field>
                </div>
                <ul className="divide-y divide-border">
                  {(
                    [
                      { key: "stopOnReply", label: "S'arrêter à la première réponse" },
                      { key: "trackOpens", label: "Suivre les ouvertures" },
                      { key: "trackClicks", label: "Suivre les clics" },
                    ] as const
                  ).map((opt) => (
                    <li key={opt.key} className="flex items-center justify-between gap-4 py-3">
                      <span className="text-sm">{opt.label}</span>
                      <Switch
                        checked={settings[opt.key]}
                        onCheckedChange={(v) => setSetting(opt.key, v)}
                        aria-label={opt.label}
                      />
                    </li>
                  ))}
                </ul>
              </OptionalSection>
            </div>

            <FormFooter
              missing={missing}
              submitting={isSubmitting}
              disabled={missing.length > 0}
              submitLabel={editing ? "Enregistrer" : "Créer la séquence"}
              onCancel={handleCancel}
            />
          </div>

          <aside className="min-w-0 flex-[1_1_18rem] self-start @container lg:sticky lg:top-4">
            <section className="section-atelier space-y-4 p-4">
              <h2 className="section-atelier__title text-base">Aperçu</h2>
              <div>
                <p className="truncate font-display text-lg italic">
                  {name.trim() || "Nouvelle séquence"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {objective} · {status === "active" ? "active" : "brouillon"}
                </p>
              </div>
              <ol className="space-y-2 border-t border-border/60 pt-4">
                {[...steps]
                  .sort((a, b) => a.delay - b.delay)
                  .map((s) => {
                    const Icon = CHANNEL[s.type].icon;
                    return (
                      <li key={s.id} className="flex items-center gap-2 text-xs">
                        <span className="w-9 shrink-0 tabular-nums text-muted-foreground">
                          {dayLabel(s.delay)}
                        </span>
                        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span
                          className={cn(
                            "truncate",
                            isIncomplete(s) && "italic text-muted-foreground",
                          )}
                        >
                          {(s.type === "email" ? s.subject : s.content)?.trim() ||
                            `${CHANNEL[s.type].label} à rédiger`}
                        </span>
                      </li>
                    );
                  })}
              </ol>
              <p className="border-t border-border/60 pt-4 text-xs leading-relaxed text-muted-foreground">
                {settings.dailyLimit} envois par jour,{" "}
                {settings.sendDays.join(", ") || "aucun jour"}, de{" "}
                {formatTime(settings.sendWindowStart)} à {formatTime(settings.sendWindowEnd)}.
                {settings.stopOnReply && " S'arrête à la première réponse."}
              </p>
            </section>
          </aside>
        </div>
      </form>
    </div>
  );
}
