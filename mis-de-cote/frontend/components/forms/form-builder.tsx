// frontend/components/forms/form-builder.tsx
// Éditeur de formulaire, utilisé pour la création et pour la modification.

import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import {
  AlignLeft,
  ArrowLeft,
  CheckSquare,
  Code,
  Copy,
  GripVertical,
  List,
  Mail,
  Phone,
  Plus,
  Trash2,
  Type,
} from "@/components/icons";
import { PageHeader } from "@/components/common/ui-primitives";
import { CustomSelect } from "@/components/common/custom-select";
import { Switch } from "@/components/ui/switch";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import {
  EMAIL_PATTERN,
  FORM_INPUT_CLASS as inputCls,
  FormField as Field,
  FormFooter,
  OptionalSection,
} from "@/components/common/form-kit";
import { useAppStore } from "@/lib/state/store";
import type {
  FormField as FormFieldDef,
  FormFieldTarget,
  FormFieldType,
  FormItem,
  FormSettings,
} from "@/lib/data/mock-data";
import { cn } from "@/lib/core/utils";
import { embedSnippet } from "@/lib/forms/embed";

const TYPES: { value: FormFieldType; label: string; icon: typeof Type }[] = [
  { value: "text", label: "Texte", icon: Type },
  { value: "email", label: "Email", icon: Mail },
  { value: "phone", label: "Téléphone", icon: Phone },
  { value: "textarea", label: "Paragraphe", icon: AlignLeft },
  { value: "select", label: "Liste", icon: List },
  { value: "checkbox", label: "Case à cocher", icon: CheckSquare },
];
const TYPE = Object.fromEntries(TYPES.map((t) => [t.value, t])) as Record<
  FormFieldType,
  (typeof TYPES)[number]
>;

const TARGETS: { value: FormFieldTarget; label: string }[] = [
  { value: "none", label: "Rien, garder la réponse" },
  { value: "name", label: "Nom" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Téléphone" },
  { value: "company", label: "Entreprise" },
  { value: "title", label: "Poste" },
  { value: "notes", label: "Notes" },
];

const DEFAULT_TARGET: Record<FormFieldType, FormFieldTarget> = {
  text: "none",
  email: "email",
  phone: "phone",
  textarea: "notes",
  select: "none",
  checkbox: "none",
};

const DEFAULT_LABEL: Record<FormFieldType, string> = {
  text: "Nouveau champ",
  email: "Email professionnel",
  phone: "Téléphone",
  textarea: "Votre message",
  select: "Choisissez une option",
  checkbox: "J'accepte d'être recontacté",
};

const DEFAULT_SETTINGS: FormSettings = {
  submitLabel: "Envoyer",
  successMessage: "Merci, nous revenons vers vous très vite.",
  createLead: true,
};

const uid = () => crypto.randomUUID();

function makeField(type: FormFieldType): FormFieldDef {
  return {
    id: uid(),
    type,
    label: DEFAULT_LABEL[type],
    placeholder: "",
    required: type === "email",
    options: type === "select" ? ["Option 1", "Option 2"] : undefined,
    mapTo: DEFAULT_TARGET[type],
  };
}

const STARTER: FormFieldDef[] = [
  { ...makeField("text"), label: "Nom complet", required: true, mapTo: "name" },
  { ...makeField("email"), required: true },
  { ...makeField("text"), label: "Entreprise", mapTo: "company" },
  { ...makeField("textarea"), label: "Votre besoin" },
];

export function FormBuilder({ existing }: { existing?: FormItem }) {
  const navigate = useNavigate();
  const { addForm, updateForm, addActivity, sequences } = useAppStore();
  const editing = Boolean(existing);

  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [status, setStatus] = useState<FormItem["status"]>(existing?.status ?? "draft");
  const [fields, setFields] = useState<FormFieldDef[]>(
    existing?.fields?.length ? existing.fields.map((f) => ({ ...f })) : STARTER,
  );
  const [settings, setSettings] = useState<FormSettings>({
    ...DEFAULT_SETTINGS,
    ...existing?.settings,
  });
  const [open, setOpen] = useState({ after: false, lead: false });
  const [submitting, setSubmitting] = useState(false);

  const setSetting = <K extends keyof FormSettings>(k: K, v: FormSettings[K]) =>
    setSettings((s) => ({ ...s, [k]: v }));
  const updateField = (id: string, patch: Partial<FormFieldDef>) =>
    setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const removeField = (id: string) => setFields((fs) => fs.filter((f) => f.id !== id));
  const addField = (type: FormFieldType) => setFields((fs) => [...fs, makeField(type)]);

  const onDragEnd = (r: DropResult) => {
    if (!r.destination) return;
    setFields((fs) => {
      const next = [...fs];
      const [moved] = next.splice(r.source.index, 1);
      next.splice(r.destination!.index, 0, moved!);
      return next;
    });
  };

  const hasEmail = fields.some((f) => f.mapTo === "email");
  const emptyLabels = fields.filter((f) => !f.label.trim()).length;
  const notifyInvalid = Boolean(
    settings.notifyEmail?.trim() && !EMAIL_PATTERN.test(settings.notifyEmail.trim()),
  );
  const missing = [
    !name.trim() && "nom",
    fields.length === 0 && "au moins un champ",
    emptyLabels > 0 && `${emptyLabels} champ${emptyLabels > 1 ? "s" : ""} sans titre`,
    notifyInvalid && "email de notification valide",
  ].filter(Boolean) as string[];

  const backTo = () => navigate({ to: "/app/forms" });

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    if (missing.length) {
      toast.error(`Il manque : ${missing.join(", ")}`);
      if (notifyInvalid) setOpen((o) => ({ ...o, lead: true }));
      return;
    }
    setSubmitting(true);
    const data = {
      name: name.trim(),
      description: description.trim() || undefined,
      status,
      fields: fields.map((f) => ({ ...f, label: f.label.trim() })),
      settings: {
        ...settings,
        submitLabel: settings.submitLabel.trim() || "Envoyer",
        redirectUrl: settings.redirectUrl?.trim() || undefined,
        notifyEmail: settings.notifyEmail?.trim() || undefined,
      },
    };
    if (existing) {
      updateForm(existing.id, data);
      addActivity("Formulaire modifié", data.name);
      toast.success("Formulaire enregistré");
    } else {
      addForm(data);
      addActivity("Formulaire créé", data.name);
      toast.success(`Formulaire « ${data.name} » créé`);
    }
    setSubmitting(false);
    backTo();
  };

  useKeyboardShortcuts([
    { key: "s", mod: true, allowInInput: true, handler: () => handleSubmit() },
    { key: "enter", mod: true, allowInInput: true, handler: () => handleSubmit() },
  ]);

  return (
    <div className="mx-auto w-full max-w-[1200px] pb-10">
      <div className="mb-4">
        <Link
          to="/app/forms"
          className="inline-flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Formulaires
        </Link>
      </div>

      <PageHeader
        eyebrow={editing ? "Modifier le formulaire" : "Nouveau formulaire"}
        title={editing ? (existing?.name ?? "") : "Créer un formulaire."}
        description={
          editing
            ? "Les changements s'appliquent dès l'enregistrement, là où il est intégré."
            : "Chaque réponse peut devenir un prospect dans votre base."
        }
      />

      <form onSubmit={handleSubmit} noValidate autoComplete="off">
        <div className="mt-6 flex flex-wrap items-start gap-x-12 gap-y-8">
          <div className="min-w-0 flex-[999_1_34rem] space-y-8">
            <section className="section-atelier space-y-4 p-4 md:p-6">
              <h2 className="section-atelier__title text-base">L'essentiel</h2>
              <Field label="Nom du formulaire" required htmlFor="fm-name">
                <input
                  id="fm-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Demander une démo"
                  aria-required
                  autoFocus={!editing}
                  className={inputCls}
                />
              </Field>
              <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                <Field label="Phrase d'introduction" htmlFor="fm-desc">
                  <input
                    id="fm-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Laissez-nous vos coordonnées, on vous répond sous 24 h."
                    className={inputCls}
                  />
                </Field>
                <Field label="Statut">
                  <div
                    role="radiogroup"
                    className="grid h-11 grid-cols-2 gap-1 rounded-lg border border-border bg-background p-1"
                  >
                    {(
                      [
                        { v: "draft", l: "Brouillon" },
                        { v: "live", l: "En ligne" },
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
              <div>
                <h2 className="text-base font-semibold">Champs</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {fields.length} champ{fields.length > 1 ? "s" : ""}
                  {fields.length > 1 && " · glissez pour réordonner"}
                  {!hasEmail && " · ajoutez un email pour pouvoir recontacter"}
                </p>
              </div>

              <DragDropContext onDragEnd={onDragEnd}>
                <Droppable droppableId="fields">
                  {(drop) => (
                    <ol ref={drop.innerRef} {...drop.droppableProps} className="space-y-3">
                      {fields.map((f, i) => {
                        const Icon = TYPE[f.type].icon;
                        return (
                          <Draggable key={f.id} draggableId={f.id} index={i}>
                            {(drag, snap) => (
                              <li
                                ref={drag.innerRef}
                                {...drag.draggableProps}
                                className={cn(
                                  "space-y-3 rounded-xl border border-border bg-background p-4 transition-shadow",
                                  snap.isDragging && "shadow-float",
                                )}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    {...drag.dragHandleProps}
                                    className="-ml-1 cursor-grab text-muted-foreground active:cursor-grabbing"
                                    aria-label={`Déplacer le champ ${i + 1}`}
                                  >
                                    <GripVertical className="size-4" />
                                  </span>
                                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-surface text-muted-foreground">
                                    <Icon className="size-3.5" />
                                  </span>
                                  <CustomSelect
                                    label="Type"
                                    value={f.type}
                                    onChange={(v) => {
                                      const type = v as FormFieldType;
                                      updateField(f.id, {
                                        type,
                                        options:
                                          type === "select"
                                            ? (f.options ?? ["Option 1", "Option 2"])
                                            : undefined,
                                        mapTo:
                                          f.mapTo === DEFAULT_TARGET[f.type]
                                            ? DEFAULT_TARGET[type]
                                            : f.mapTo,
                                      });
                                    }}
                                    options={TYPES.map((t) => ({ value: t.value, label: t.label }))}
                                  />
                                  <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                                    Obligatoire
                                    <Switch
                                      checked={f.required}
                                      onCheckedChange={(v) => updateField(f.id, { required: v })}
                                      aria-label={`Champ ${i + 1} obligatoire`}
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => removeField(f.id)}
                                    className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                    aria-label={`Supprimer le champ ${i + 1}`}
                                    title="Supprimer le champ"
                                  >
                                    <Trash2 className="size-4" />
                                  </button>
                                </div>

                                <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                                  <input
                                    value={f.label}
                                    onChange={(e) => updateField(f.id, { label: e.target.value })}
                                    placeholder="Titre du champ"
                                    aria-label={`Titre du champ ${i + 1}`}
                                    className={cn(
                                      inputCls,
                                      !f.label.trim() && "border-destructive/60",
                                    )}
                                  />
                                  {f.type === "checkbox" ? (
                                    <p className="flex items-center text-xs text-muted-foreground">
                                      Le titre s'affiche à côté de la case.
                                    </p>
                                  ) : (
                                    <input
                                      value={f.placeholder ?? ""}
                                      onChange={(e) =>
                                        updateField(f.id, { placeholder: e.target.value })
                                      }
                                      placeholder="Texte d'aide dans le champ (facultatif)"
                                      aria-label={`Texte d'aide du champ ${i + 1}`}
                                      className={inputCls}
                                    />
                                  )}
                                </div>

                                {f.type === "select" && (
                                  <Field label="Choix proposés, un par ligne">
                                    <textarea
                                      value={(f.options ?? []).join("\n")}
                                      onChange={(e) =>
                                        updateField(f.id, {
                                          options: e.target.value.split("\n"),
                                        })
                                      }
                                      rows={3}
                                      className={cn(inputCls, "h-auto resize-y py-2")}
                                    />
                                  </Field>
                                )}

                                {f.type !== "checkbox" && (
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                    <span>Remplit la fiche prospect :</span>
                                    <CustomSelect
                                      value={f.mapTo}
                                      onChange={(v) =>
                                        updateField(f.id, { mapTo: v as FormFieldTarget })
                                      }
                                      title="Champ du prospect"
                                      options={TARGETS}
                                    />
                                  </div>
                                )}
                              </li>
                            )}
                          </Draggable>
                        );
                      })}
                      {drop.placeholder}
                    </ol>
                  )}
                </Droppable>
              </DragDropContext>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Ajouter :</span>
                {TYPES.map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => addField(t.value)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-border px-3 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      <Plus className="size-3.5" />
                      <Icon className="size-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="border-t border-border">
              <OptionalSection
                title="Après l'envoi"
                hint="Texte du bouton, message de confirmation, redirection"
                filled={
                  [settings.submitLabel, settings.successMessage, settings.redirectUrl].filter(
                    (v) => v?.trim(),
                  ).length
                }
                total={3}
                open={open.after}
                onToggle={() => setOpen((o) => ({ ...o, after: !o.after }))}
              >
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="Texte du bouton" htmlFor="fm-submit">
                    <input
                      id="fm-submit"
                      value={settings.submitLabel}
                      onChange={(e) => setSetting("submitLabel", e.target.value)}
                      placeholder="Envoyer"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Rediriger vers (facultatif)" htmlFor="fm-redirect">
                    <input
                      id="fm-redirect"
                      value={settings.redirectUrl ?? ""}
                      onChange={(e) => setSetting("redirectUrl", e.target.value)}
                      placeholder="https://votresite.fr/merci"
                      className={inputCls}
                    />
                  </Field>
                </div>
                <Field label="Message de confirmation" htmlFor="fm-success">
                  <textarea
                    id="fm-success"
                    value={settings.successMessage}
                    onChange={(e) => setSetting("successMessage", e.target.value)}
                    rows={2}
                    className={cn(inputCls, "h-auto resize-y py-2")}
                  />
                </Field>
              </OptionalSection>

              <OptionalSection
                title="Dans LeadCortex"
                hint="Prospect créé, séquence, notification"
                filled={
                  (settings.createLead ? 1 : 0) +
                  (settings.sequenceId ? 1 : 0) +
                  (settings.notifyEmail?.trim() ? 1 : 0)
                }
                total={3}
                open={open.lead}
                onToggle={() => setOpen((o) => ({ ...o, lead: !o.lead }))}
              >
                <label className="flex cursor-pointer items-center justify-between gap-4">
                  <span>
                    <span className="block text-sm">Créer un prospect à chaque réponse</span>
                    <span className="block text-xs text-muted-foreground">
                      Avec les champs reliés à la fiche prospect.
                    </span>
                  </span>
                  <Switch
                    checked={settings.createLead}
                    onCheckedChange={(v) => setSetting("createLead", v)}
                    aria-label="Créer un prospect à chaque réponse"
                  />
                </label>
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="L'inscrire dans une séquence">
                    <CustomSelect
                      variant="field"
                      title="Séquence"
                      value={settings.sequenceId ?? "none"}
                      onChange={(v) => setSetting("sequenceId", v === "none" ? undefined : v)}
                      options={[
                        { value: "none", label: "Aucune" },
                        ...sequences.map((s) => ({ value: s.id, label: s.name })),
                      ]}
                    />
                  </Field>
                  <Field
                    label="Me prévenir à"
                    htmlFor="fm-notify"
                    error={notifyInvalid ? "Adresse incomplète" : undefined}
                  >
                    <input
                      id="fm-notify"
                      type="email"
                      value={settings.notifyEmail ?? ""}
                      onChange={(e) => setSetting("notifyEmail", e.target.value)}
                      placeholder="vous@entreprise.fr"
                      aria-invalid={notifyInvalid}
                      className={cn(inputCls, notifyInvalid && "border-destructive")}
                    />
                  </Field>
                </div>
              </OptionalSection>
            </div>

            <FormFooter
              missing={missing}
              submitting={submitting}
              disabled={missing.length > 0}
              submitLabel={editing ? "Enregistrer" : "Créer le formulaire"}
              onCancel={backTo}
            />
          </div>

          <aside className="space-y-4 min-w-0 flex-[1_1_22rem] self-start @container lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
            <section className="section-atelier space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="section-atelier__title text-base">Aperçu</h2>
                <span className="text-xs text-muted-foreground">Tel que vu sur votre site</span>
              </div>
              <FormPreview
                name={name}
                description={description}
                fields={fields}
                submitLabel={settings.submitLabel}
              />
            </section>
            {existing && <EmbedCode id={existing.id} />}
          </aside>
        </div>
      </form>
    </div>
  );
}

/** Rendu du formulaire tel qu'il apparaîtra sur le site du client (non fonctionnel ici). */
export function FormPreview({
  name,
  description,
  fields,
  submitLabel,
}: {
  name: string;
  description?: string;
  fields: FormFieldDef[];
  submitLabel: string;
}) {
  const box =
    "pointer-events-none w-full rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground";
  return (
    <div aria-hidden className="space-y-4 rounded-xl border border-border bg-background p-5">
      <div>
        <p className="text-base font-semibold">{name.trim() || "Votre formulaire"}</p>
        {description?.trim() && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
      </div>
      {fields.map((f) =>
        f.type === "checkbox" ? (
          <p key={f.id} className="flex items-start gap-2 text-sm">
            <span className="mt-0.5 size-4 shrink-0 rounded border border-border" />
            <span>
              {f.label || "Case à cocher"}
              {f.required && <span className="text-destructive"> *</span>}
            </span>
          </p>
        ) : (
          <div key={f.id} className="space-y-1.5">
            <p className="text-xs font-medium">
              {f.label || "Champ sans titre"}
              {f.required && <span className="text-destructive"> *</span>}
            </p>
            {f.type === "textarea" ? (
              <div className={cn(box, "h-16 py-2")}>{f.placeholder}</div>
            ) : f.type === "select" ? (
              <div className={cn(box, "flex h-9 items-center justify-between")}>
                <span className="truncate">
                  {f.placeholder || f.options?.find((o) => o.trim()) || "Choisir"}
                </span>
                <span>▾</span>
              </div>
            ) : (
              <div className={cn(box, "flex h-9 items-center truncate")}>{f.placeholder}</div>
            )}
          </div>
        ),
      )}
      <div className="flex h-10 items-center justify-center rounded-lg bg-foreground text-sm font-medium text-background">
        {submitLabel.trim() || "Envoyer"}
      </div>
    </div>
  );
}

export function EmbedCode({ id }: { id: string }) {
  const code = embedSnippet(id);
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Code className="size-4 text-muted-foreground" /> Intégrer sur votre site
        </h2>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(code);
            toast.success("Code copié");
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs transition-colors hover:bg-surface"
        >
          <Copy className="size-3.5" /> Copier
        </button>
      </div>
      <pre className="overflow-x-auto rounded-lg border border-border bg-surface/40 p-3 font-mono text-xs leading-relaxed">
        {code}
      </pre>
      <p className="text-xs text-muted-foreground">
        Collez ce code là où le formulaire doit apparaître.
      </p>
    </section>
  );
}
