// frontend/routes/app/deals/new.tsx

import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, X } from "@/components/icons";
import { PageHeader } from "@/components/common/ui-primitives";
import { SearchSelect } from "@/components/common/search-select";
import { CompanyLogo } from "@/components/company-logo";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CreateFormSkeleton } from "@/components/skeletons";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useAppStore } from "@/lib/state/store";
import type { Deal } from "@/lib/data/mock-data";
import {
  FORM_INPUT_CLASS as inputCls,
  FormField as Field,
  FormFooter,
  OptionalSection,
} from "@/components/common/form-kit";
import { addDays, fromISODate, startOfToday, toISODate } from "@/lib/tasks/utils";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/deals/new")({
  head: () => ({ meta: [{ title: "Nouvelle opportunité · LeadCortex" }] }),
  pendingComponent: () => <CreateFormSkeleton />,
  component: NewDealPage,
});

type OpenStage = Extract<Deal["stage"], "qualified" | "proposal" | "negotiation">;

const STAGES: { value: OpenStage; label: string; hint: string; probability: number }[] = [
  { value: "qualified", label: "Qualifiée", hint: "Besoin confirmé", probability: 20 },
  { value: "proposal", label: "Proposition", hint: "Offre envoyée", probability: 50 },
  { value: "negotiation", label: "Négociation", hint: "Derniers détails", probability: 75 },
];

const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const shortDate = (d: Date) =>
  d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(".", "");
const longDate = (d: Date) =>
  d.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function endOfMonth(from: Date) {
  return new Date(from.getFullYear(), from.getMonth() + 1, 0);
}
function endOfQuarter(from: Date) {
  return new Date(from.getFullYear(), Math.floor(from.getMonth() / 3) * 3 + 3, 0);
}

function NewDealPage() {
  const navigate = useNavigate();
  const { addDeal, addActivity, companies, leads } = useAppStore();

  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [company, setCompany] = useState("");
  const [contact, setContact] = useState("");
  const [stage, setStage] = useState<OpenStage>("qualified");
  const [probability, setProbability] = useState(20);
  const [probabilityTouched, setProbabilityTouched] = useState(false);
  const [closeDate, setCloseDate] = useState<string | undefined>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [nextStep, setNextStep] = useState("");
  const [notes, setNotes] = useState("");
  const [contextOpen, setContextOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const companyOptions = useMemo(
    () =>
      companies.map((c) => ({
        value: c.name,
        label: c.name,
        description: [c.industry, c.location].filter((v) => v && v !== "—").join(" · "),
      })),
    [companies],
  );
  const contactOptions = useMemo(() => {
    const scoped = company
      ? leads.filter((l) => l.company.trim().toLowerCase() === company.trim().toLowerCase())
      : leads;
    return (scoped.length ? scoped : leads).map((l) => ({
      value: l.name,
      label: l.name,
      description: [l.title, l.company].filter(Boolean).join(" · "),
    }));
  }, [leads, company]);

  const amountValue = Number(amount.replace(/\s/g, "")) || 0;
  const weighted = (amountValue * probability) / 100;
  const close = fromISODate(closeDate);
  const today = startOfToday();
  const QUICK_DATES = [
    { label: "Dans 30 jours", date: addDays(today, 30) },
    { label: "Fin du mois", date: endOfMonth(today) },
    { label: "Fin du trimestre", date: endOfQuarter(today) },
  ];

  const chooseStage = (s: OpenStage) => {
    setStage(s);
    if (!probabilityTouched) setProbability(STAGES.find((x) => x.value === s)!.probability);
  };

  const chooseContact = (v: string) => {
    setContact(v);
    const lead = leads.find((l) => l.name === v);
    if (lead && !company) setCompany(lead.company);
  };

  const missing = [!name.trim() && "nom", amountValue <= 0 && "montant"].filter(
    Boolean,
  ) as string[];

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    if (missing.length) {
      toast.error(`Il manque : ${missing.join(", ")}`);
      return;
    }
    setSubmitting(true);
    try {
      const deal = addDeal({
        name: name.trim(),
        company: company.trim(),
        contact: contact.trim(),
        amount: amountValue,
        stage,
        probability,
        close: close ? shortDate(close) : "à définir",
        closeDate,
        nextStep: nextStep.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      addActivity("Opportunité créée", `${deal.name} · ${euros(deal.amount)}`);
      toast.success(`Opportunité « ${deal.name} » créée`);
      navigate({ to: "/app/deals/$id", params: { id: deal.id } });
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = () => navigate({ to: "/app/deals" });

  useKeyboardShortcuts([
    { key: "s", mod: true, allowInInput: true, handler: () => void handleSubmit() },
    { key: "enter", mod: true, allowInInput: true, handler: () => void handleSubmit() },
  ]);

  return (
    <div className="mx-auto w-full max-w-[1100px] pb-10">
      <div className="mb-4">
        <button
          type="button"
          onClick={cancel}
          className="inline-flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Opportunités
        </button>
      </div>

      <PageHeader
        eyebrow="Nouvelle opportunité"
        title="Créer une opportunité."
        description="Un nom et un montant suffisent. Le reste se complète en route."
      />

      <form onSubmit={handleSubmit} noValidate autoComplete="off">
        <div className="mt-6 flex flex-wrap items-start gap-x-12 gap-y-8">
          <div className="min-w-0 flex-[999_1_34rem] space-y-8">
            <section className="section-atelier space-y-4 p-4 md:p-6">
              <h2 className="section-atelier__title text-base">L'essentiel</h2>
              <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                <Field label="Nom de l'opportunité" required htmlFor="dl-name">
                  <input
                    id="dl-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Licence annuelle, équipe commerciale"
                    aria-required
                    autoFocus
                    className={inputCls}
                  />
                </Field>
                <Field label="Montant" required htmlFor="dl-amount">
                  <div className="relative">
                    <input
                      id="dl-amount"
                      inputMode="numeric"
                      value={amount}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
                        setAmount(digits ? Number(digits).toLocaleString("fr-FR") : "");
                      }}
                      placeholder="12 000"
                      aria-required
                      className={cn(inputCls, "pr-9 text-right tabular-nums")}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                      €
                    </span>
                  </div>
                </Field>
              </div>
              <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                <Field label="Entreprise">
                  <SearchSelect
                    className="[&>button]:h-11"
                    value={company}
                    onChange={setCompany}
                    options={companyOptions}
                    placeholder="Choisir ou saisir"
                    searchPlaceholder="Rechercher une entreprise"
                    title="Vos entreprises"
                    allowCustom
                    allowClear
                  />
                </Field>
                <Field label="Contact">
                  <SearchSelect
                    className="[&>button]:h-11"
                    value={contact}
                    onChange={chooseContact}
                    options={contactOptions}
                    placeholder="Choisir ou saisir"
                    searchPlaceholder="Rechercher un prospect"
                    title={company ? `Prospects de ${company}` : "Vos prospects"}
                    allowCustom
                    allowClear
                  />
                </Field>
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="text-base font-semibold">Où en est-elle ?</h2>
              <div
                role="radiogroup"
                aria-label="Étape"
                className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]"
              >
                {STAGES.map((s, i) => {
                  const on = stage === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => chooseStage(s.value)}
                      className={cn(
                        "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors",
                        on
                          ? "border-primary/50 bg-primary/5"
                          : "border-border bg-background hover:bg-surface",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums",
                          on
                            ? "bg-primary text-primary-foreground"
                            : "bg-surface text-muted-foreground",
                        )}
                      >
                        {i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{s.label}</span>
                        <span className="block text-xs text-muted-foreground">{s.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-6 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                <Field label="Chance de signer" htmlFor="dl-prob">
                  <div className="flex h-11 items-center gap-4">
                    <input
                      id="dl-prob"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={probability}
                      onChange={(e) => {
                        setProbability(Number(e.target.value));
                        setProbabilityTouched(true);
                      }}
                      className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--primary)]"
                    />
                    <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums">
                      {probability} %
                    </span>
                  </div>
                </Field>

                <Field label="Clôture prévue">
                  <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                    <div className="flex gap-2">
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          className={cn(
                            "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm transition-colors hover:border-primary/40",
                            calendarOpen && "border-primary/50 ring-2 ring-primary/20",
                          )}
                        >
                          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
                          <span className={cn("truncate", !close && "text-muted-foreground")}>
                            {close ? longDate(close) : "Choisir une date"}
                          </span>
                        </button>
                      </PopoverTrigger>
                      {close && (
                        <button
                          type="button"
                          onClick={() => setCloseDate(undefined)}
                          className="grid size-11 shrink-0 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                          aria-label="Retirer la date"
                          title="Retirer la date"
                        >
                          <X className="size-4" />
                        </button>
                      )}
                    </div>
                    <PopoverContent align="start" className="w-auto p-2">
                      <div className="flex flex-wrap gap-1 px-1 pb-2">
                        {QUICK_DATES.map((q) => (
                          <button
                            key={q.label}
                            type="button"
                            onClick={() => {
                              setCloseDate(toISODate(q.date));
                              setCalendarOpen(false);
                            }}
                            className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                      <Calendar
                        mode="single"
                        selected={close}
                        defaultMonth={close ?? today}
                        disabled={{ before: today }}
                        onSelect={(d) => {
                          setCloseDate(d ? toISODate(d) : undefined);
                          setCalendarOpen(false);
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </Field>
              </div>
            </section>

            <div className="border-t border-border">
              <OptionalSection
                title="Contexte"
                hint="Prochaine étape, notes"
                filled={[nextStep, notes].filter((v) => v.trim()).length}
                total={2}
                open={contextOpen}
                onToggle={() => setContextOpen((v) => !v)}
              >
                <Field label="Prochaine étape" htmlFor="dl-next">
                  <input
                    id="dl-next"
                    value={nextStep}
                    onChange={(e) => setNextStep(e.target.value)}
                    placeholder="Envoyer la proposition révisée jeudi"
                    className={inputCls}
                  />
                </Field>
                <Field label="Notes" htmlFor="dl-notes">
                  <textarea
                    id="dl-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder="Décideurs, budget, concurrents, objections"
                    className={cn(inputCls, "h-auto resize-y py-2")}
                  />
                </Field>
              </OptionalSection>
            </div>

            <FormFooter
              missing={missing}
              submitting={submitting}
              disabled={missing.length > 0}
              submitLabel="Créer l'opportunité"
              onCancel={cancel}
            />
          </div>

          <aside className="min-w-0 flex-[1_1_18rem] self-start @container lg:sticky lg:top-4">
            <section className="section-atelier space-y-4 p-4">
              <h2 className="section-atelier__title text-base">Aperçu</h2>
              <div className="flex items-start gap-3">
                <CompanyLogo name={company || "?"} size={36} rounded="lg" className="shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {name.trim() || "Nouvelle opportunité"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[company, contact].filter(Boolean).join(" · ") || "Entreprise à définir"}
                  </p>
                </div>
              </div>
              <div className="border-t border-border/60 pt-4">
                <p className="text-2xl font-semibold tabular-nums">{euros(amountValue)}</p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {euros(weighted)} pondérés à {probability} %
                </p>
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-200"
                    style={{ width: `${probability}%` }}
                  />
                </div>
              </div>
              <dl className="space-y-2 border-t border-border/60 pt-4 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Étape</dt>
                  <dd>{STAGES.find((s) => s.value === stage)!.label}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Clôture</dt>
                  <dd>{close ? shortDate(close) : "À définir"}</dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      </form>
    </div>
  );
}
