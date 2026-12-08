// frontend/routes/app/people/new.tsx

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Sparkles,
  Mail,
  Phone as PhoneIcon,
  ChevronDown,
  Search,
  Loader2,
  Radio,
  X,
} from "@/components/icons";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useAppStore } from "@/lib/state/store";
import { errorMessage } from "@/lib/people/lead-sync";
import { CreateFormSkeleton } from "@/components/skeletons";
import { SearchSelect, type SearchSelectOption } from "@/components/common/search-select";
import {
  COUNTRY_CODES,
  REGION_ORDER,
  flagFromIso,
  getCountryByIso,
} from "@/components/ai-assistant/country-codes";
import { openAssistant } from "@/components/ai-assistant/assistant-bus";
import { CompanyLogo } from "@/components/company-logo";
import { LetterAvatar } from "@/components/ui/letter-avatar";
import { PageHeader } from "@/components/common/ui-primitives";
import { ScoreStepper } from "@/components/ui/score-stepper";
import { ImageUploader } from "@/components/ui/image-uploader";
import { KeyboardShortcutsDialog } from "@/components/common/keyboard-shortcuts-dialog";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { searchCompanies, type CompanyResult, guessDomainFromName } from "@/lib/companies/database";
import { INDUSTRY_OPTIONS, SIGNAL_OPTIONS, STAGE_OPTIONS } from "@/lib/people/helpers";
import { cn } from "@/lib/core/utils";
import {
  EMAIL_PATTERN,
  FORM_INPUT_CLASS as inputCls,
  FormCompletion,
  FormField as Field,
  FormFooter,
  OptionalSection,
} from "@/components/common/form-kit";

import { leadListActions, reloadLeadLists } from "@/lib/people/use-lead-lists";

export const Route = createFileRoute("/app/people/new")({
  head: () => ({ meta: [{ title: "Nouveau prospect · Sonavit" }] }),
  pendingComponent: () => <CreateFormSkeleton />,
  // `list` : liste où ranger le prospect créé (bouton d'une liste vide).
  validateSearch: (search: Record<string, unknown>): { list?: string } =>
    typeof search.list === "string" ? { list: search.list } : {},
  component: NewPeoplePage,
});

type FormData = {
  name: string;
  title: string;
  company: string;
  companyDomain: string;
  industry: string;
  location: string;
  email: string;
  phoneCountry: string;
  phoneLocal: string;
  linkedin: string;
  website: string;
  signal: string;
  stage: string;
  score: string;
  tags: string;
  notes: string;
  avatarUrl: string;
  companyLogoUrl: string;
};

const emptyForm: FormData = {
  name: "",
  title: "",
  company: "",
  companyDomain: "",
  industry: "",
  location: "",
  email: "",
  phoneCountry: "FR",
  phoneLocal: "",
  linkedin: "",
  website: "",
  signal: "",
  stage: "new",
  score: "",
  tags: "",
  notes: "",
  avatarUrl: "",
  companyLogoUrl: "",
};

const OPTIONAL_GROUPS = {
  visual: ["avatarUrl", "companyLogoUrl"] as const,
  basics: ["industry", "location"] as const,
  contact: ["email", "phoneLocal", "linkedin", "website"] as const,
  qualif: ["signal", "score", "tags", "notes"] as const,
};

const OPTIONAL_TOTAL = Object.values(OPTIONAL_GROUPS).reduce((n, arr) => n + arr.length, 0);

const COUNTRY_OPTIONS: SearchSelectOption[] = (() => {
  const sorted = [...COUNTRY_CODES].sort((a, b) => {
    const ra = REGION_ORDER.indexOf(a.region);
    const rb = REGION_ORDER.indexOf(b.region);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, "fr");
  });
  return sorted.map((c) => ({
    value: c.iso,
    label: c.name,
    description: `${c.dial} · ${c.iso}`,
    icon: <span className="text-base leading-none">{c.flag}</span>,
    keywords: `${c.iso} ${c.dial} ${c.name.toLowerCase()} ${c.region.toLowerCase()}`,
    group: c.region,
  }));
})();

function LivePreviewCard({ form, companyQuery }: { form: FormData; companyQuery: string }) {
  const displayName = form.name.trim() || "Nouveau prospect";
  const displayTitle = form.title.trim() || "Poste à définir";
  const displayCompany = form.company.trim() || companyQuery.trim() || "Entreprise à définir";
  const dial = getCountryByIso(form.phoneCountry)?.dial ?? "+33";
  const stageLabel =
    STAGE_OPTIONS.find((s) => s.value === form.stage)?.label ?? form.stage ?? "Nouveau";

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <div className="shrink-0">
          {form.avatarUrl ? (
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: "9999px",
                overflow: "hidden",
                boxShadow: "0 0 0 2px color-mix(in oklab, var(--primary) 20%, transparent)",
              }}
            >
              <img
                src={form.avatarUrl}
                alt=""
                draggable={false}
                style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
              />
            </div>
          ) : (
            <LetterAvatar name={displayName} size={64} shape="circle" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg italic leading-tight truncate">{displayName}</p>
          <p className="mt-0.5 text-xs text-muted-foreground truncate">{displayTitle}</p>
          <div className="mt-2 flex items-center gap-1.5 min-w-0">
            {form.companyLogoUrl ? (
              <div
                className="shrink-0"
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 4,
                  overflow: "hidden",
                  backgroundColor: "var(--background)",
                }}
              >
                <img
                  src={form.companyLogoUrl}
                  alt=""
                  draggable={false}
                  style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>
            ) : (
              <CompanyLogo name={displayCompany} size={14} className="shrink-0" />
            )}
            <span className="text-xs truncate">{displayCompany}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <span className="counter-pill counter-pill--sm">{stageLabel}</span>
        {form.signal && (
          <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-[10px] text-warning">
            <Radio className="size-2.5 shrink-0" />
            <span className="truncate">{form.signal}</span>
          </span>
        )}
        {form.score && (
          <span className="counter-pill counter-pill--sm">{Number(form.score).toFixed(1)}/10</span>
        )}
      </div>

      {(form.email || form.phoneLocal) && (
        <div className="space-y-1 pt-3 border-t border-border/60">
          {form.email && (
            <p className="text-[10px] font-mono text-muted-foreground truncate flex items-center gap-1">
              <Mail className="size-2.5 shrink-0" />
              {form.email}
            </p>
          )}
          {form.phoneLocal && (
            <p className="text-[10px] font-mono text-muted-foreground flex items-center gap-1">
              <PhoneIcon className="size-2.5 shrink-0" />
              {dial} {form.phoneLocal}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function NewPeoplePage() {
  const navigate = useNavigate();
  const { addActivity, createLead, companies } = useAppStore();
  const { list: listId } = Route.useSearch();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [form, setForm] = useState<FormData>(emptyForm);
  const [openSections, setOpenSections] = useState({
    profile: false,
    contact: false,
    qualif: false,
  });
  const [emailChecked, setEmailChecked] = useState(false);
  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const [companyOpen, setCompanyOpen] = useState(false);
  const [companyQuery, setCompanyQuery] = useState("");
  const [companyResults, setCompanyResults] = useState<CompanyResult[]>([]);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [companyDropdownStyle, setCompanyDropdownStyle] = useState<CSSProperties | null>(null);
  const companyInputRef = useRef<HTMLInputElement>(null);

  const currentCountry = useMemo(
    () => getCountryByIso(form.phoneCountry) ?? getCountryByIso("FR")!,
    [form.phoneCountry],
  );

  const update = <K extends keyof FormData>(key: K, value: FormData[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    const q = companyQuery.trim();
    if (!q) {
      setCompanyResults([]);
      return;
    }
    setCompanyLoading(true);
    const timer = setTimeout(async () => {
      const data = await searchCompanies(q, 8);
      setCompanyResults(data);
      setCompanyLoading(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [companyQuery]);

  const userCompaniesFiltered = useMemo(() => {
    const q = companyQuery.trim().toLowerCase();
    if (!q) return companies.slice(0, 5);
    return companies
      .filter((c) => c.name.toLowerCase().includes(q) || (c.domain ?? "").toLowerCase().includes(q))
      .slice(0, 6);
  }, [companies, companyQuery]);

  const hasAnyResult = userCompaniesFiltered.length > 0 || companyResults.length > 0;

  const computeDropdownStyle = useCallback(() => {
    if (!companyInputRef.current) return;
    const r = companyInputRef.current.getBoundingClientRect();
    const spaceAbove = r.top - 8;
    const vh = window.innerHeight;
    if (vh - r.bottom < 240 && spaceAbove >= 200) {
      setCompanyDropdownStyle({
        position: "fixed",
        top: r.top - 4,
        left: r.left,
        width: r.width,
        maxHeight: Math.min(380, spaceAbove),
        transform: "translateY(-100%)",
        zIndex: 9999,
      });
    } else {
      setCompanyDropdownStyle({
        position: "fixed",
        top: r.bottom + 4,
        left: r.left,
        width: r.width,
        maxHeight: Math.min(380, vh - r.bottom - 20),
        zIndex: 9999,
      });
    }
  }, []);

  useEffect(() => {
    if (!companyOpen) return;
    computeDropdownStyle();
    const h = () => computeDropdownStyle();
    window.addEventListener("resize", h);
    window.addEventListener("scroll", h, true);
    return () => {
      window.removeEventListener("resize", h);
      window.removeEventListener("scroll", h, true);
    };
  }, [companyOpen, computeDropdownStyle]);

  useEffect(() => {
    if (!companyOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (companyInputRef.current?.contains(t)) return;
      if (t.closest?.("[data-company-dropdown]")) return;
      setCompanyOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCompanyOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [companyOpen]);

  const selectUserCompany = (c: (typeof companies)[number]) => {
    setForm((prev) => ({
      ...prev,
      company: c.name,
      companyDomain: c.domain ?? "",
      industry: prev.industry || c.industry,
      location: prev.location || c.location,
    }));
    setCompanyOpen(false);
    setCompanyQuery("");
  };

  const selectApiCompany = (c: CompanyResult) => {
    const domain = c.domain || guessDomainFromName(c.name) || "";
    setForm((prev) => ({
      ...prev,
      company: c.name,
      companyDomain: domain,
      industry: prev.industry || c.industry,
      location: prev.location || c.location,
    }));
    setCompanyOpen(false);
    setCompanyQuery("");
  };

  const handleOpenAiAssistant = () => {
    setIsGenerating(true);
    setTimeout(() => {
      openAssistant({
        prompt: `Génère une fiche prospect complète à partir des informations ci-dessous.\n\nNom :\nPoste :\nEntreprise :\nSecteur :\nLocalisation :\nEmail :\nTéléphone :\nLinkedIn :\nSignal :\nScore estimé (0-10) :\nTags :`,
      });
      setIsGenerating(false);
      toast.success("Assistant IA ouvert");
    }, 300);
  };

  const computedCompany = form.company.trim() || companyQuery.trim();
  const canGoStep2 = Boolean(form.name.trim() && form.title.trim() && computedCompany);

  const requiredFilled = [form.name.trim(), form.title.trim(), computedCompany].filter(
    Boolean,
  ).length;
  const requiredTotal = 3;

  const visualFilled = OPTIONAL_GROUPS.visual.filter((k) => String(form[k]).trim() !== "").length;
  const basicsFilled = OPTIONAL_GROUPS.basics.filter((k) => String(form[k]).trim() !== "").length;
  const contactFilled = OPTIONAL_GROUPS.contact.filter((k) => String(form[k]).trim() !== "").length;
  const qualifFilled = OPTIONAL_GROUPS.qualif.filter((k) => String(form[k]).trim() !== "").length;

  const emailError =
    emailChecked && form.email.trim() && !EMAIL_PATTERN.test(form.email.trim())
      ? "Adresse incomplète, par exemple jean@entreprise.fr"
      : undefined;
  const missing = [
    !form.name.trim() && "nom",
    !form.title.trim() && "poste",
    !computedCompany && "entreprise",
  ].filter(Boolean);

  const optionalFilled = visualFilled + basicsFilled + contactFilled + qualifFilled;
  const totalFilled = requiredFilled + optionalFilled;
  const totalFields = requiredTotal + OPTIONAL_TOTAL;
  const completionPercent = Math.round((totalFilled / totalFields) * 100);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;
    const finalCompany = form.company.trim() || companyQuery.trim();
    if (!form.name.trim() || !form.title.trim() || !finalCompany) {
      toast.error("Remplissez les champs obligatoires : nom, poste et entreprise");
      return;
    }
    if (form.email.trim() && !EMAIL_PATTERN.test(form.email.trim())) {
      setEmailChecked(true);
      setOpenSections((prev) => ({ ...prev, contact: true }));
      toast.error("Vérifiez l'adresse email");
      return;
    }
    setIsSubmitting(true);
    try {
      const fullPhone = form.phoneLocal.trim()
        ? `${currentCountry.dial} ${form.phoneLocal.trim()}`
        : undefined;
      const created = await createLead({
        name: form.name.trim(),
        title: form.title.trim(),
        company: finalCompany,
        industry: form.industry || "—",
        location: form.location || "—",
        status: "queued",
        score: form.score ? Number(form.score) : null,
        email: form.email || undefined,
        phone: fullPhone,
        signal: form.signal || undefined,
        stage: (form.stage as any) || "new",
        saved: false,
        avatarUrl: form.avatarUrl || undefined,
        companyLogoUrl: form.companyLogoUrl || undefined,
        linkedin: form.linkedin.trim() || undefined,
        website: form.website.trim() || undefined,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        notes: form.notes.trim(),
      });
      addActivity("Prospect créé", `${form.name} · ${finalCompany}`);
      toast.success(`Prospect ${form.name.trim()} créé`, {
        description: "Vous pouvez compléter la fiche à tout moment.",
      });
      if (listId) {
        await reloadLeadLists();
        leadListActions.add(listId, [created.id]);
        navigate({ to: "/app/people" });
      } else navigate({ to: "/app/people/$id", params: { id: created.id } });
    } catch (error: any) {
      toast.error(errorMessage(error, "La création a échoué."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // « ? » se tape avec Maj sur les claviers courants, d'où shift: true.
  useKeyboardShortcuts([
    { key: "s", mod: true, allowInInput: true, handler: () => void handleSubmit() },
    { key: "enter", mod: true, allowInInput: true, handler: () => void handleSubmit() },
    { key: "?", shift: true, handler: () => setShortcutsOpen(true) },
  ]);

  return (
    <div className="mx-auto w-full max-w-[1100px] pb-10">
      <div className="mb-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate({ to: "/app/people" })}
          className="inline-flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Prospects
        </button>
        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          className="hidden h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground md:inline-flex"
          title="Voir les raccourcis clavier"
        >
          <kbd className="rounded border border-border px-1 font-mono">?</kbd>
          Raccourcis
        </button>
      </div>

      <PageHeader
        eyebrow="Nouveau prospect"
        title="Créer une fiche."
        description="Le nom, le poste et l'entreprise suffisent."
        actions={
          <button
            type="button"
            onClick={handleOpenAiAssistant}
            disabled={isGenerating}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface disabled:opacity-50"
          >
            <Sparkles className="size-4 text-primary" />
            {isGenerating ? "…" : "Remplir avec l'IA"}
          </button>
        }
      />

      <form onSubmit={handleSubmit} noValidate autoComplete="off">
        <div className="mt-6 flex flex-wrap items-start gap-x-12 gap-y-8">
          <div className="min-w-0 flex-[999_1_34rem] space-y-6">
            <FormCompletion
              percent={completionPercent}
              requiredFilled={requiredFilled}
              requiredTotal={requiredTotal}
              optionalFilled={optionalFilled}
              optionalTotal={OPTIONAL_TOTAL}
            />

            <section className="section-atelier space-y-4 p-4 md:p-6">
              <h2 className="section-atelier__title text-base">L'essentiel</h2>
              <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                <Field label="Nom complet" required htmlFor="np-name">
                  <input
                    id="np-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => update("name", e.target.value)}
                    placeholder="Jean Dupont"
                    aria-required
                    className={inputCls}
                    autoFocus
                  />
                </Field>

                <Field label="Poste" required htmlFor="np-title">
                  <input
                    id="np-title"
                    type="text"
                    value={form.title}
                    onChange={(e) => update("title", e.target.value)}
                    placeholder="Directrice marketing"
                    aria-required
                    className={inputCls}
                  />
                </Field>
              </div>

              <Field label="Entreprise" required htmlFor="np-company">
                <div className="relative">
                  {!companyOpen && form.company ? (
                    <div className="flex h-11 items-center gap-2 rounded-lg border border-border bg-background pl-3 pr-1">
                      <CompanyLogo
                        name={form.company}
                        domain={form.companyDomain || undefined}
                        logoUrl={form.companyLogoUrl || undefined}
                        size={20}
                        className="shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCompanyQuery(form.company);
                          setCompanyOpen(true);
                        }}
                        className="min-w-0 flex-1 truncate text-left text-sm"
                      >
                        {form.company}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          update("company", "");
                          update("companyDomain", "");
                          setCompanyQuery("");
                        }}
                        className="grid size-8 shrink-0 place-items-center rounded-md transition-colors hover:bg-surface"
                        aria-label="Effacer l'entreprise"
                      >
                        <X className="size-4 text-muted-foreground" />
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        id="np-company"
                        ref={companyInputRef}
                        type="text"
                        value={companyQuery}
                        onChange={(e) => {
                          setCompanyQuery(e.target.value);
                          setCompanyOpen(true);
                        }}
                        onFocus={() => setCompanyOpen(true)}
                        placeholder="Rechercher ou saisir une entreprise"
                        aria-required
                        className={cn(inputCls, "pl-10 pr-10")}
                        autoFocus={companyOpen}
                      />
                      {companyLoading && (
                        <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                      )}
                    </div>
                  )}
                </div>
                {!form.company && companyQuery.trim() && (
                  <p className="text-xs text-muted-foreground">
                    Le nom sera gardé tel quel. Une suggestion remplit aussi le secteur et la ville.
                  </p>
                )}
              </Field>
            </section>

            <div className="border-t border-border">
              <OptionalSection
                title="Profil"
                hint="Photo, logo, secteur, ville"
                filled={visualFilled + basicsFilled}
                total={OPTIONAL_GROUPS.visual.length + OPTIONAL_GROUPS.basics.length}
                open={openSections.profile}
                onToggle={() => toggleSection("profile")}
              >
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-4">
                  <ImageUploader
                    type="avatar"
                    name={form.name}
                    src={form.avatarUrl}
                    onChange={(url) => update("avatarUrl", url)}
                    label="Photo"
                  />
                  <ImageUploader
                    type="logo"
                    name={form.company || companyQuery}
                    src={form.companyLogoUrl}
                    onChange={(url) => update("companyLogoUrl", url)}
                    label="Logo entreprise"
                  />
                </div>
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="Secteur">
                    <SearchSelect
                      className="[&>button]:h-11"
                      value={form.industry}
                      onChange={(v) => update("industry", v)}
                      options={INDUSTRY_OPTIONS.map((i) => ({ value: i, label: i }))}
                      placeholder="Sélectionner ou créer"
                      searchPlaceholder="Rechercher ou créer un secteur"
                      title="Secteurs"
                      allowCustom
                      allowClear
                    />
                  </Field>
                  <Field label="Ville" htmlFor="np-location">
                    <input
                      id="np-location"
                      type="text"
                      value={form.location}
                      onChange={(e) => update("location", e.target.value)}
                      placeholder="Paris"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </OptionalSection>

              <OptionalSection
                title="Coordonnées"
                hint="Email, téléphone, LinkedIn, site web"
                filled={contactFilled}
                total={OPTIONAL_GROUPS.contact.length}
                open={openSections.contact}
                onToggle={() => toggleSection("contact")}
              >
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="Email" htmlFor="np-email" error={emailError}>
                    <input
                      id="np-email"
                      type="email"
                      value={form.email}
                      onChange={(e) => update("email", e.target.value)}
                      onBlur={() => setEmailChecked(true)}
                      placeholder="jean.dupont@entreprise.fr"
                      aria-invalid={Boolean(emailError)}
                      className={cn(inputCls, emailError && "border-destructive")}
                    />
                  </Field>

                  <Field label="Téléphone" htmlFor="np-phone">
                    <div className="flex items-stretch gap-2">
                      <SearchSelect
                        className="shrink-0"
                        value={form.phoneCountry}
                        onChange={(v) => update("phoneCountry", v)}
                        options={COUNTRY_OPTIONS}
                        placeholder="FR"
                        searchPlaceholder="Pays"
                        title="Choisir un pays"
                        minPanelWidth={340}
                        renderTrigger={(selected) => {
                          const dial = selected ? getCountryByIso(selected.value)?.dial : "+33";
                          return (
                            <span className="flex h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm transition-colors hover:border-primary/40">
                              <span className="text-base leading-none">
                                {flagFromIso(selected?.value ?? "FR")}
                              </span>
                              <span className="tabular-nums">{dial}</span>
                              <ChevronDown className="size-3 text-muted-foreground" />
                            </span>
                          );
                        }}
                      />
                      <input
                        id="np-phone"
                        type="tel"
                        inputMode="tel"
                        value={form.phoneLocal}
                        onChange={(e) => update("phoneLocal", e.target.value)}
                        placeholder="6 12 34 56 78"
                        className={cn(inputCls, "min-w-0 flex-1")}
                      />
                    </div>
                  </Field>

                  <Field label="LinkedIn" htmlFor="np-linkedin">
                    <input
                      id="np-linkedin"
                      type="text"
                      value={form.linkedin}
                      onChange={(e) => update("linkedin", e.target.value)}
                      placeholder="linkedin.com/in/jean-dupont"
                      className={inputCls}
                    />
                  </Field>

                  <Field label="Site web" htmlFor="np-website">
                    <input
                      id="np-website"
                      type="text"
                      value={form.website}
                      onChange={(e) => update("website", e.target.value)}
                      placeholder="entreprise.com"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </OptionalSection>

              <OptionalSection
                title="Qualification"
                hint="Étape, score, signal, tags, notes"
                filled={qualifFilled}
                total={OPTIONAL_GROUPS.qualif.length}
                open={openSections.qualif}
                onToggle={() => toggleSection("qualif")}
              >
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="Étape">
                    <SearchSelect
                      className="[&>button]:h-11"
                      value={form.stage}
                      onChange={(v) => update("stage", v)}
                      options={STAGE_OPTIONS}
                      placeholder="Sélectionner"
                      searchPlaceholder="Rechercher une étape"
                      title="Étapes"
                    />
                  </Field>
                  <Field label="Score sur 10">
                    <ScoreStepper
                      className="h-11"
                      value={form.score}
                      onChange={(v) => update("score", v)}
                      step={1}
                      placeholder="-"
                    />
                  </Field>
                  <Field label="Signal d'intérêt">
                    <SearchSelect
                      className="[&>button]:h-11"
                      value={form.signal}
                      onChange={(v) => update("signal", v)}
                      options={SIGNAL_OPTIONS.map((v) => ({ value: v, label: v }))}
                      placeholder="Sélectionner ou créer"
                      searchPlaceholder="Rechercher ou créer un signal"
                      title="Signaux"
                      allowCustom
                      allowClear
                    />
                  </Field>
                  <Field label="Tags" htmlFor="np-tags">
                    <input
                      id="np-tags"
                      type="text"
                      value={form.tags}
                      onChange={(e) => update("tags", e.target.value)}
                      placeholder="prioritaire, salon 2026"
                      className={inputCls}
                    />
                  </Field>
                </div>
                <Field label="Notes internes" htmlFor="np-notes">
                  <textarea
                    id="np-notes"
                    value={form.notes}
                    onChange={(e) => update("notes", e.target.value)}
                    rows={3}
                    placeholder="Contexte, historique, prochaine action"
                    className={cn(inputCls, "h-auto resize-y py-2")}
                  />
                </Field>
              </OptionalSection>
            </div>

            <FormFooter
              missing={missing as string[]}
              submitting={isSubmitting}
              disabled={!canGoStep2}
              submitLabel="Créer le prospect"
              onCancel={() => navigate({ to: "/app/people" })}
            />
          </div>

          <aside className="min-w-0 flex-[1_1_18rem] self-start @container lg:sticky lg:top-4">
            <section className="section-atelier space-y-4 p-4">
              <h2 className="section-atelier__title text-base">Aperçu</h2>
              <LivePreviewCard form={form} companyQuery={companyQuery} />
            </section>
          </aside>
        </div>
      </form>

      {companyOpen &&
        companyDropdownStyle &&
        createPortal(
          <div
            data-company-dropdown
            style={companyDropdownStyle}
            className="overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover shadow-2xl animate-in fade-in-0 zoom-in-95"
          >
            {userCompaniesFiltered.length > 0 && (
              <>
                <p className="border-b border-border/60 bg-surface/40 px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Mes entreprises
                </p>
                {userCompaniesFiltered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectUserCompany(c)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-surface"
                  >
                    <CompanyLogo
                      name={c.name}
                      domain={c.domain ?? undefined}
                      logoUrl={c.companyLogoUrl || undefined}
                      size={24}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{c.name}</p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {c.industry} · {c.location}
                      </p>
                    </div>
                  </button>
                ))}
              </>
            )}

            {companyResults.length > 0 && (
              <>
                <p
                  className={cn(
                    "border-b border-border/60 bg-surface/40 px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground",
                    userCompaniesFiltered.length > 0 && "border-t border-border",
                  )}
                >
                  Suggestions
                </p>
                {companyResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectApiCompany(c)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-surface"
                  >
                    <CompanyLogo name={c.name} size={24} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{c.name}</p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {c.industry} · {c.location}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{c.category}</span>
                  </button>
                ))}
              </>
            )}

            {companyLoading && !hasAnyResult && (
              <div className="p-4 text-center">
                <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" />
              </div>
            )}
            {!companyLoading && !hasAnyResult && (
              <p className="px-3 py-5 text-center text-[11px] text-muted-foreground">
                {companyQuery.trim()
                  ? "Aucune entreprise trouvée. Le nom saisi sera gardé."
                  : "Tapez pour rechercher une entreprise"}
              </p>
            )}
          </div>,
          document.body,
        )}

      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
