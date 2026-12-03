// frontend/routes/app/companies/new.tsx

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/ui-primitives";
import { ArrowLeft, Sparkles, MapPin, Users, Search, Loader2, X } from "@/components/icons";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useAppStore } from "@/lib/state/store";
import { CreateFormSkeleton } from "@/components/skeletons";
import { SearchSelect } from "@/components/common/search-select";
import { CompanyLogo } from "@/components/company-logo";
import { ImageUploader } from "@/components/ui/image-uploader";
import { openAssistant } from "@/components/ai-assistant/assistant-bus";
import { KeyboardShortcutsDialog } from "@/components/common/keyboard-shortcuts-dialog";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import {
  guessDomainFromName,
  recordCompanyUse,
  searchCompanies,
  type CompanyResult,
} from "@/lib/companies/database";
import { INDUSTRY_OPTIONS, SIZE_OPTIONS, INTENT_OPTIONS } from "@/lib/companies/helpers";
import {
  FORM_INPUT_CLASS as inputCls,
  FormCompletion,
  FormField as Field,
  FormFooter,
  OptionalSection,
} from "@/components/common/form-kit";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/companies/new")({
  head: () => ({ meta: [{ title: "Nouvelle entreprise · LeadCortex" }] }),
  pendingComponent: () => <CreateFormSkeleton variant="company" />,
  component: NewCompanyPage,
});

type FormData = {
  name: string;
  domain: string;
  industry: string;
  location: string;
  employees: string;
  revenue: string;
  size: string;
  intent: "hot" | "warm" | "cold";
  linkedin: string;
  description: string;
  tags: string;
  saved: boolean;
  companyLogoUrl: string;
};

const emptyForm: FormData = {
  name: "",
  domain: "",
  industry: "",
  location: "",
  employees: "",
  revenue: "",
  size: "",
  intent: "warm",
  linkedin: "",
  description: "",
  tags: "",
  saved: false,
  companyLogoUrl: "",
};

const GROUPS = {
  essentials: ["domain", "industry"] as const,
  profile: ["companyLogoUrl", "location", "linkedin", "description"] as const,
  figures: ["employees", "size", "revenue"] as const,
  follow: ["intent", "tags", "saved"] as const,
};
const OPTIONAL_TOTAL = Object.values(GROUPS).reduce((n, g) => n + g.length, 0);

const isFilled = (v: unknown) => (typeof v === "boolean" ? v : String(v ?? "").trim() !== "");

const AI_PROMPT_TEMPLATE = `Crée une nouvelle entreprise à partir des informations ci-dessous.

Renseigne chaque ligne (une information par ligne, tu peux laisser vide ce que tu ne sais pas) :

▸ Nom de l'entreprise :
▸ Domaine (site web) :
▸ Secteur :
▸ Ville, pays :
▸ Effectif estimé :
▸ Chiffre d'affaires :
▸ Tranche de taille (1-10, 11-50, 51-200, 201-500, 500-1K, 1K-5K, 5K+) :
▸ Intention d'achat (forte / moyenne / faible) :
▸ LinkedIn (page entreprise) :
▸ Tags :
▸ Description :

Consignes :
• Utilise uniquement des sources publiques fiables (site officiel, LinkedIn, actualités récentes).
• Signale les informations incertaines ou non trouvées.
• Propose un angle d'approche commerciale en 2 phrases.`;

function LivePreviewCard({ form }: { form: FormData }) {
  const displayName = form.name.trim() || "Nouvelle entreprise";
  const displayDomain = form.domain.trim() || guessDomainFromName(form.name) || "";
  const intentLabel = INTENT_OPTIONS.find((o) => o.value === form.intent)?.label;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        {form.companyLogoUrl ? (
          <img
            src={form.companyLogoUrl}
            alt=""
            draggable={false}
            className="size-14 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <CompanyLogo name={displayName} size={56} rounded="lg" className="shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold leading-tight">{displayName}</p>
          {displayDomain && (
            <p className="mt-1 truncate text-xs text-muted-foreground">{displayDomain}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {form.industry && <span className="counter-pill counter-pill--sm">{form.industry}</span>}
        {form.size && <span className="counter-pill counter-pill--sm">{form.size}</span>}
        {intentLabel && <span className="counter-pill counter-pill--sm">{intentLabel}</span>}
      </div>

      {(form.location || form.employees) && (
        <div className="space-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
          {form.location && (
            <p className="flex items-center gap-2 truncate">
              <MapPin className="size-3 shrink-0" />
              {form.location}
            </p>
          )}
          {form.employees && (
            <p className="flex items-center gap-2 truncate tabular-nums">
              <Users className="size-3 shrink-0" />
              {Number(form.employees).toLocaleString("fr-FR")} employés
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function NewCompanyPage() {
  const navigate = useNavigate();
  const { addCompany, addActivity, companies, leads } = useAppStore();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [form, setForm] = useState<FormData>(emptyForm);
  const [openSections, setOpenSections] = useState({
    profile: false,
    figures: false,
    follow: false,
  });
  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const [companyOpen, setCompanyOpen] = useState(false);
  const [companyQuery, setCompanyQuery] = useState("");
  const [companyResults, setCompanyResults] = useState<CompanyResult[]>([]);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [companyDropdownStyle, setCompanyDropdownStyle] = useState<CSSProperties | null>(null);
  const companyInputRef = useRef<HTMLInputElement>(null);
  // Fiche de l'annuaire choisie, et le site pré-rempli à ce moment-là.
  const pickedRef = useRef<{ company: CompanyResult; autoDomain: string } | null>(null);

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

  const matchingLeadsForName = useMemo(() => {
    const name = form.name.trim().toLowerCase();
    if (!name) return [];
    return leads.filter((l) => l.company.trim().toLowerCase() === name);
  }, [leads, form.name]);

  // La liste s'ouvre sous le champ, au-dessus seulement faute de place.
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
      name: c.name,
      domain: prev.domain || c.domain || "",
      industry: prev.industry || c.industry,
      location: prev.location || c.location,
      size: prev.size || c.size,
      revenue: prev.revenue || c.revenue,
      employees: prev.employees || (c.employees > 0 ? String(c.employees) : ""),
      intent: c.intent,
      companyLogoUrl: prev.companyLogoUrl || c.companyLogoUrl || "",
    }));
    setCompanyOpen(false);
    setCompanyQuery("");
  };

  const selectApiCompany = (c: CompanyResult) => {
    const domain = c.domain || guessDomainFromName(c.name) || "";
    pickedRef.current = { company: c, autoDomain: c.domain ? "" : domain };
    setForm((prev) => ({
      ...prev,
      name: c.name,
      domain: prev.domain || domain,
      industry: prev.industry || c.industry,
      location: prev.location || c.location,
      size: prev.size || c.size,
      employees: prev.employees || (c.employees > 0 ? String(c.employees) : ""),
    }));
    setCompanyOpen(false);
    setCompanyQuery("");
  };

  const finalName = form.name.trim() || companyQuery.trim();
  const filledIn = (keys: readonly (keyof FormData)[]) =>
    keys.filter((k) => isFilled(form[k])).length;
  const essentialsFilled = filledIn(GROUPS.essentials);
  const profileFilled = filledIn(GROUPS.profile);
  const figuresFilled = filledIn(GROUPS.figures);
  const followFilled = filledIn(GROUPS.follow);
  const requiredFilled = finalName ? 1 : 0;
  const optionalFilled = essentialsFilled + profileFilled + figuresFilled + followFilled;
  const completionPercent = Math.round(
    ((requiredFilled + optionalFilled) / (1 + OPTIONAL_TOTAL)) * 100,
  );

  const handleOpenAiAssistant = () => {
    setIsGenerating(true);
    setTimeout(() => {
      openAssistant({ prompt: AI_PROMPT_TEMPLATE });
      setIsGenerating(false);
      toast.success("Assistant IA ouvert");
    }, 300);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;
    if (!finalName) {
      toast.error("Le nom de l'entreprise est requis");
      return;
    }
    setIsSubmitting(true);
    await new Promise((r) => setTimeout(r, 400));

    try {
      const domain = form.domain.trim() || guessDomainFromName(finalName) || "";
      const created = addCompany({
        name: finalName,
        domain,
        industry: form.industry || "Technology",
        location: form.location || "—",
        size: form.size || "—",
        revenue: form.revenue || "—",
        employees: Number(form.employees) || 0,
        intent: form.intent,
        saved: form.saved,
        companyLogoUrl: form.companyLogoUrl || undefined,
        linkedin: form.linkedin.trim() || undefined,
        website: domain ? `https://${domain}` : undefined,
        description: form.description.trim() || undefined,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });

      addActivity("Entreprise créée", finalName);
      const picked = pickedRef.current;
      if (picked && picked.company.name === finalName) {
        // Un site saisi par le client (pas notre devinette) enrichit l'annuaire partagé.
        const typed = form.domain.trim();
        recordCompanyUse(picked.company, typed && typed !== picked.autoDomain ? typed : undefined);
      }
      const n = matchingLeadsForName.length;
      toast.success(`Entreprise ${finalName} créée`, {
        description: n
          ? `${n} prospect${n > 1 ? "s" : ""} déjà lié${n > 1 ? "s" : ""}.`
          : "Vous pouvez ajouter des contacts depuis la fiche.",
      });
      navigate({ to: "/app/companies/$id", params: { id: created.id } });
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de la création");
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
          onClick={() => navigate({ to: "/app/companies" })}
          className="inline-flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Entreprises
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
        eyebrow="Nouvelle entreprise"
        title="Créer une fiche."
        description="Le nom suffit. Une suggestion remplit le reste."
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
              requiredTotal={1}
              optionalFilled={optionalFilled}
              optionalTotal={OPTIONAL_TOTAL}
            />

            <section className="section-atelier space-y-4 p-4 md:p-6">
              <h2 className="section-atelier__title text-base">L'essentiel</h2>

              <Field label="Nom de l'entreprise" required htmlFor="nc-name">
                {!companyOpen && form.name ? (
                  <div className="flex h-11 items-center gap-2 rounded-lg border border-border bg-background pl-3 pr-1">
                    <CompanyLogo
                      name={form.name}
                      domain={form.domain || undefined}
                      logoUrl={form.companyLogoUrl || undefined}
                      size={20}
                      className="shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCompanyQuery(form.name);
                        setCompanyOpen(true);
                      }}
                      className="min-w-0 flex-1 truncate text-left text-sm"
                    >
                      {form.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        update("name", "");
                        update("domain", "");
                        setCompanyQuery("");
                      }}
                      className="grid size-8 shrink-0 place-items-center rounded-md transition-colors hover:bg-surface"
                      aria-label="Effacer le nom"
                    >
                      <X className="size-4 text-muted-foreground" />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="nc-name"
                      ref={companyInputRef}
                      type="text"
                      value={companyQuery}
                      onChange={(e) => {
                        setCompanyQuery(e.target.value);
                        update("name", e.target.value);
                        setCompanyOpen(true);
                      }}
                      onFocus={() => setCompanyOpen(true)}
                      placeholder="Rechercher ou saisir un nom"
                      aria-required
                      className={cn(inputCls, "pl-10 pr-10")}
                      autoFocus
                    />
                    {companyLoading && (
                      <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                    )}
                  </div>
                )}
                {matchingLeadsForName.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {matchingLeadsForName.length} prospect
                    {matchingLeadsForName.length > 1 ? "s" : ""} déjà rattaché
                    {matchingLeadsForName.length > 1 ? "s" : ""} à ce nom
                  </p>
                )}
              </Field>

              <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                <Field label="Domaine" htmlFor="nc-domain">
                  <input
                    id="nc-domain"
                    type="text"
                    value={form.domain}
                    onChange={(e) => update("domain", e.target.value)}
                    placeholder="entreprise.com"
                    className={inputCls}
                  />
                </Field>
                <Field label="Secteur">
                  <SearchSelect
                    className="[&>button]:h-11"
                    value={form.industry}
                    onChange={(v) => update("industry", v)}
                    options={INDUSTRY_OPTIONS}
                    placeholder="Sélectionner ou créer"
                    searchPlaceholder="Rechercher ou créer un secteur"
                    title="Secteurs"
                    allowCustom
                    allowClear
                  />
                </Field>
              </div>
            </section>

            <div className="border-t border-border">
              <OptionalSection
                title="Profil"
                hint="Logo, ville, LinkedIn, description"
                filled={profileFilled}
                total={GROUPS.profile.length}
                open={openSections.profile}
                onToggle={() => toggleSection("profile")}
              >
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <ImageUploader
                    type="logo"
                    name={form.name}
                    src={form.companyLogoUrl}
                    onChange={(url) => update("companyLogoUrl", url)}
                    label="Logo"
                  />
                  <div className="space-y-4">
                    <Field label="Ville" htmlFor="nc-location">
                      <input
                        id="nc-location"
                        type="text"
                        value={form.location}
                        onChange={(e) => update("location", e.target.value)}
                        placeholder="Paris, FR"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="LinkedIn" htmlFor="nc-linkedin">
                      <input
                        id="nc-linkedin"
                        type="text"
                        value={form.linkedin}
                        onChange={(e) => update("linkedin", e.target.value)}
                        placeholder="linkedin.com/company/entreprise"
                        className={inputCls}
                      />
                    </Field>
                  </div>
                </div>
                <Field label="Description" htmlFor="nc-description">
                  <textarea
                    id="nc-description"
                    value={form.description}
                    onChange={(e) => update("description", e.target.value)}
                    rows={3}
                    placeholder="Activité, enjeux, signaux repérés"
                    className={cn(inputCls, "h-auto resize-y py-2")}
                  />
                </Field>
              </OptionalSection>

              <OptionalSection
                title="Chiffres clés"
                hint="Effectif, taille, chiffre d'affaires"
                filled={figuresFilled}
                total={GROUPS.figures.length}
                open={openSections.figures}
                onToggle={() => toggleSection("figures")}
              >
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
                  <Field label="Effectif" htmlFor="nc-employees">
                    <input
                      id="nc-employees"
                      type="text"
                      inputMode="numeric"
                      value={form.employees}
                      onChange={(e) => update("employees", e.target.value.replace(/\D/g, ""))}
                      placeholder="250"
                      className={cn(inputCls, "tabular-nums")}
                    />
                  </Field>
                  <Field label="Taille">
                    <SearchSelect
                      className="[&>button]:h-11"
                      value={form.size}
                      onChange={(v) => update("size", v)}
                      options={SIZE_OPTIONS}
                      placeholder="Sélectionner"
                      searchPlaceholder="PME, ETI, 500"
                      title="Tranches de taille"
                      allowClear
                    />
                  </Field>
                  <Field label="Chiffre d'affaires" htmlFor="nc-revenue">
                    <input
                      id="nc-revenue"
                      type="text"
                      value={form.revenue}
                      onChange={(e) => update("revenue", e.target.value)}
                      placeholder="12 M€"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </OptionalSection>

              <OptionalSection
                title="Suivi"
                hint="Intention d'achat, tags, favoris"
                filled={followFilled}
                total={GROUPS.follow.length}
                open={openSections.follow}
                onToggle={() => toggleSection("follow")}
              >
                <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
                  <Field label="Intention d'achat">
                    <SearchSelect
                      className="[&>button]:h-11"
                      value={form.intent}
                      onChange={(v) => update("intent", v as FormData["intent"])}
                      options={INTENT_OPTIONS}
                      placeholder="Sélectionner"
                      searchPlaceholder="Forte, moyenne"
                      title="Niveau d'intention"
                    />
                  </Field>
                  <Field label="Tags" htmlFor="nc-tags">
                    <input
                      id="nc-tags"
                      type="text"
                      value={form.tags}
                      onChange={(e) => update("tags", e.target.value)}
                      placeholder="ICP, croissance, outbound"
                      className={inputCls}
                    />
                  </Field>
                </div>
                <label className="flex cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={form.saved}
                    onChange={(e) => update("saved", e.target.checked)}
                    className="size-4 accent-[var(--primary)]"
                  />
                  Ajouter aux favoris
                </label>
              </OptionalSection>
            </div>

            <FormFooter
              missing={finalName ? [] : ["nom"]}
              submitting={isSubmitting}
              disabled={!finalName}
              submitLabel="Créer l'entreprise"
              onCancel={() => navigate({ to: "/app/companies" })}
            />
          </div>

          <aside className="min-w-0 flex-[1_1_18rem] self-start @container lg:sticky lg:top-4">
            <section className="section-atelier space-y-4 p-4">
              <h2 className="section-atelier__title text-base">Aperçu</h2>
              <LivePreviewCard form={form} />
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
                <p className="border-b border-border/60 bg-surface/40 px-3 py-2 text-xs font-medium text-muted-foreground">
                  Mes entreprises
                </p>
                {userCompaniesFiltered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectUserCompany(c)}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface"
                  >
                    <CompanyLogo
                      name={c.name}
                      domain={c.domain ?? undefined}
                      logoUrl={c.companyLogoUrl || undefined}
                      size={24}
                      className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{c.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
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
                    "border-b border-border/60 bg-surface/40 px-3 py-2 text-xs font-medium text-muted-foreground",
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
                    className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface"
                  >
                    <CompanyLogo name={c.name} size={24} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{c.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.industry} · {c.location}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{c.category}</span>
                  </button>
                ))}
              </>
            )}

            {companyLoading && companyResults.length === 0 && (
              <div className="p-4 text-center">
                <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" />
              </div>
            )}
            {!companyLoading &&
              userCompaniesFiltered.length === 0 &&
              companyResults.length === 0 && (
                <p className="px-3 py-5 text-center text-xs text-muted-foreground">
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
