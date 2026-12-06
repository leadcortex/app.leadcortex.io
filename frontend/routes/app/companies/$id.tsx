// frontend/routes/app/companies/$id.tsx

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useDropTarget } from "@/hooks/use-drop-target";
import { Badge } from "@/components/common/ui-primitives";
import { useAppStore } from "@/lib/state/store";
import { errorMessage } from "@/lib/people/lead-sync";
import {
  AlertCircle,
  ArrowLeft,
  Copy,
  Edit,
  ExternalLink,
  Globe,
  Linkedin,
  Mail,
  Pencil,
  Plus,
  Save,
  Send,
  Star,
  Tag as TagIcon,
  Trash2,
  X,
} from "@/components/icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DetailViewSkeleton } from "@/components/skeletons";
import { ActionMenu } from "@/components/common/action-menu";
import { CompanyLogo } from "@/components/company-logo";
import { LetterAvatar } from "@/components/ui/letter-avatar";
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog";
import { useContextMenu } from "@/hooks/use-context-menu";
import { ContextMenu, type ContextMenuSection } from "@/components/common/context-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EditCompanyDialog } from "@/components/companies/edit-company-dialog";
import { intentLabels } from "@/lib/companies/helpers";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/companies/$id")({
  head: () => ({ meta: [{ title: "Entreprise · LeadCortex" }] }),
  pendingComponent: () => <DetailViewSkeleton />,
  component: CompaniesDetailPage,
});

type CtxPayload =
  | { type: "hero" }
  | { type: "logo" }
  | { type: "domain" }
  | { type: "linkedin" }
  | { type: "website" }
  | { type: "tag"; tag: string }
  | { type: "notes" };

function CompaniesDetailPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const store = useAppStore();
  const {
    companies,
    leads,
    activity,
    toggleCompanySaved,
    updateCompany,
    deleteCompany,
    addActivity,
    createLead,
  } = store;

  const company = useMemo(
    () => companies.find((c) => String(c.id) === String(id)),
    [companies, id],
  );

  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 0);
    return () => window.clearTimeout(t);
  }, [id]);

  const [editOpen, setEditOpen] = useState(false);
  const [notesEditOpen, setNotesEditOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoCropOpen, setLogoCropOpen] = useState(false);
  const [logoCropSrc, setLogoCropSrc] = useState("");

  const [activeTab, setActiveTab] = useState<"contacts" | "activity">("contacts");

  const ctx = useContextMenu<CtxPayload>({});

  const linkedContacts = useMemo(() => {
    if (!company) return [];
    const normalized = company.name.trim().toLowerCase();
    return leads.filter((l) => l.company.trim().toLowerCase() === normalized);
  }, [leads, company]);

  const companyActivity = useMemo(() => {
    if (!company) return [];
    const normalized = company.name.toLowerCase();
    return activity.filter(
      (a) =>
        a.detail.toLowerCase().includes(normalized) || a.label.toLowerCase().includes(normalized),
    );
  }, [activity, company]);

  // Une image glissée sur la fiche devient le logo de l'entreprise.
  const logoDrop = useDropTarget({
    label: "comme logo de l'entreprise",
    track: false,
    accept: "image/*,.svg",
    single: true,
    onFiles: ([file]) =>
      file &&
      ((file: File) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string" && reader.result) {
            setLogoCropSrc(reader.result);
            setLogoCropOpen(true);
          }
        };
        reader.readAsDataURL(file);
      })(file),
  });

  if (!company && !ready) {
    return (
      <div className="p-4 md:p-8">
        <DetailViewSkeleton />
      </div>
    );
  }

  if (!company) {
    return (
      <div className="mx-auto w-full max-w-[1400px] p-4 md:p-8 text-center">
        <div className="mx-auto max-w-md rounded-xl border border-dashed border-border p-6 md:p-8">
          <AlertCircle className="size-8 mx-auto text-muted-foreground mb-4" />
          <h2 className="text-lg font-semibold">Entreprise introuvable</h2>
          <p className="text-muted-foreground text-sm mt-2">
            Elle n'existe pas ou a été supprimée.
          </p>
          <Link
            to="/app/companies"
            className="inline-flex items-center gap-2 mt-6 text-sm text-primary hover:underline"
          >
            <ArrowLeft className="size-4" /> Retour à la liste
          </Link>
        </div>
      </div>
    );
  }

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    toast.success(`${label} copié`);
  };

  const openLogoCropper = () => {
    if (company.companyLogoUrl) {
      setLogoCropSrc(company.companyLogoUrl);
      setLogoCropOpen(true);
    } else {
      logoInputRef.current?.click();
    }
  };

  const addTag = (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    const current = company.tags ?? [];
    if (current.includes(clean)) {
      toast.info("Ce tag existe déjà");
      return;
    }
    updateCompany(company.id, { tags: [...current, clean] });
    addActivity("Tag ajouté", `${company.name} · ${clean}`);
    toast.success(`Tag « ${clean} » ajouté`);
  };

  const removeTag = (tag: string) => {
    const current = company.tags ?? [];
    updateCompany(company.id, { tags: current.filter((t) => t !== tag) });
    addActivity("Tag retiré", `${company.name} · ${tag}`);
    toast.success(`Tag « ${tag} » retiré`);
  };

  const saveNotes = (notes: string) => {
    updateCompany(company.id, { notes });
    addActivity("Notes mises à jour", company.name);
    toast.success("Notes enregistrées");
  };

  const handleCreateContact = async () => {
    let newLead;
    try {
      newLead = await createLead({
        name: "Nouveau contact",
        title: "",
        company: company.name,
        industry: company.industry,
        location: company.location,
        status: "queued",
        score: null,
        stage: "new",
        saved: false,
      });
    } catch (error) {
      toast.error(errorMessage(error, "La création du contact a échoué."));
      return;
    }
    addActivity("Contact créé", `${newLead.name} · ${company.name}`);
    toast.success("Contact créé");
    navigate({ to: "/app/people/$id", params: { id: newLead.id } });
  };

  const handleSendEmail = (subject: string, body: string) => {
    const contact = linkedContacts[0];
    if (!contact?.email) {
      toast.error("Aucun contact avec un email dans cette entreprise");
      return;
    }
    addActivity("Email envoyé", `À ${contact.name} · ${subject}`);
    store.sendEmail({
      id: `e-${Date.now()}`,
      threadId: `t-${Date.now()}`,
      accountId: "acc-1",
      from: "Utilisateur <utilisateur@leadcortex.io>",
      to: [contact.email],
      subject,
      preview: body.slice(0, 140),
      body,
      time: "à l'instant",
      date: new Date().toISOString(),
      unread: false,
      status: "sent",
      folder: "sent",
    });
    toast.success("Email envoyé");
    setComposeOpen(false);
  };

  const intent = company.intent ?? "cold";
  const employees = Number(company.employees) || 0;
  const linkedinUrl = company.linkedin
    ? /^https?:\/\//.test(company.linkedin)
      ? company.linkedin
      : `https://${company.linkedin}`
    : null;

  const contextSections: ContextMenuSection[] = ctx.state
    ? (() => {
        const p = ctx.state!.payload;
        const sections: ContextMenuSection[] = [];

        if (p.type === "hero") {
          sections.push({
            id: "hero",
            items: [
              {
                id: "edit-hero",
                label: "Modifier la fiche",
                icon: Edit,
                onSelect: () => setEditOpen(true),
              },
              {
                id: "copy-name",
                label: "Copier le nom",
                icon: Copy,
                onSelect: () => copyText(company.name, "Nom"),
              },
              {
                id: "add-contact",
                label: "Ajouter un contact",
                icon: Plus,
                onSelect: handleCreateContact,
              },
              {
                id: "delete-hero",
                label: "Supprimer l'entreprise",
                icon: Trash2,
                tone: "danger",
                separatorBefore: true,
                onSelect: () => {
                  if (!confirm(`Supprimer ${company.name} ? Les contacts liés seront conservés.`))
                    return;
                  deleteCompany(company.id);
                  addActivity("Entreprise supprimée", company.name);
                  toast.success("Entreprise supprimée");
                  navigate({ to: "/app/companies" });
                },
              },
            ],
          });
        } else if (p.type === "logo") {
          sections.push({
            id: "logo",
            items: [
              {
                id: "change-logo",
                label: company.companyLogoUrl ? "Changer le logo" : "Ajouter un logo",
                icon: Edit,
                onSelect: openLogoCropper,
              },
              ...(company.companyLogoUrl
                ? [
                    {
                      id: "remove-logo",
                      label: "Supprimer le logo",
                      icon: Trash2,
                      tone: "danger" as const,
                      onSelect: () => {
                        updateCompany(company.id, { companyLogoUrl: undefined });
                        toast.success("Logo supprimé");
                      },
                    },
                  ]
                : []),
            ],
          });
        } else if (p.type === "domain" && company.domain) {
          sections.push({
            id: "domain",
            items: [
              {
                id: "copy-domain",
                label: "Copier le domaine",
                icon: Copy,
                onSelect: () => copyText(company.domain!, "Domaine"),
              },
              {
                id: "open-site",
                label: "Ouvrir le site",
                icon: ExternalLink,
                onSelect: () => window.open(`https://${company.domain}`, "_blank", "noopener"),
              },
            ],
          });
        } else if (p.type === "linkedin" && linkedinUrl) {
          const url = linkedinUrl;
          sections.push({
            id: "linkedin",
            items: [
              {
                id: "open-linkedin",
                label: "Ouvrir le profil",
                icon: ExternalLink,
                onSelect: () => window.open(url, "_blank", "noopener"),
              },
              {
                id: "copy-linkedin",
                label: "Copier le lien",
                icon: Copy,
                onSelect: () => copyText(url, "Lien LinkedIn"),
              },
            ],
          });
        } else if (p.type === "website" && company.website) {
          sections.push({
            id: "website",
            items: [
              {
                id: "open-website",
                label: "Ouvrir le site",
                icon: ExternalLink,
                onSelect: () => window.open(company.website!, "_blank", "noopener"),
              },
              {
                id: "copy-website",
                label: "Copier le lien",
                icon: Copy,
                onSelect: () => copyText(company.website!, "Site web"),
              },
            ],
          });
        } else if (p.type === "tag") {
          sections.push({
            id: "tag",
            items: [
              {
                id: "copy-tag",
                label: `Copier « ${p.tag} »`,
                icon: Copy,
                onSelect: () => copyText(p.tag, "Tag"),
              },
              {
                id: "remove-tag",
                label: "Supprimer le tag",
                icon: Trash2,
                tone: "danger",
                onSelect: () => removeTag(p.tag),
              },
            ],
          });
        } else if (p.type === "notes") {
          sections.push({
            id: "notes",
            items: [
              {
                id: "edit-notes",
                label: "Modifier les notes",
                icon: Edit,
                onSelect: () => setNotesEditOpen(true),
              },
              ...(company.notes
                ? [
                    {
                      id: "delete-notes",
                      label: "Supprimer les notes",
                      icon: Trash2,
                      tone: "danger" as const,
                      onSelect: () => saveNotes(""),
                    },
                  ]
                : []),
            ],
          });
        }

        return sections;
      })()
    : [];

  return (
    <>
      <div className="sticky top-0 z-30 -mx-3 mb-6 border-b border-border bg-background/90 px-3 py-2 backdrop-blur-xl md:-mx-6 md:px-6">
        <div className="flex items-center gap-2">
          <Link
            to="/app/companies"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
            aria-label="Retour aux entreprises"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <span className="hidden min-w-0 truncate text-sm font-medium md:inline">
            {company.name}
          </span>

          <div className="flex-1" />

          <div className="flex items-center gap-2">
            <button
              onClick={handleCreateContact}
              className="inline-flex h-8 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Plus className="size-3.5" />
              <span className="hidden xl:inline">Ajouter un contact</span>
            </button>
            <button
              onClick={() => setComposeOpen(true)}
              disabled={!linkedContacts.some((c) => c.email)}
              title={
                linkedContacts.some((c) => c.email) ? undefined : "Aucun contact avec un email"
              }
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-border px-3 text-xs transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="size-3.5" />
              <span className="hidden xl:inline">Email</span>
            </button>
            <button
              onClick={() => {
                toggleCompanySaved(company.id);
                toast.success(company.saved ? "Retiré des favoris" : "Ajouté aux favoris");
              }}
              className={cn(
                "grid size-8 place-items-center rounded-lg transition-colors hover:bg-surface",
                company.saved ? "text-primary" : "text-muted-foreground",
              )}
              title={company.saved ? "Retirer des favoris" : "Ajouter aux favoris"}
              aria-label={company.saved ? "Retirer des favoris" : "Ajouter aux favoris"}
            >
              <Star className={cn("size-4", company.saved && "fill-primary")} />
            </button>
            <ActionMenu
              items={[
                { label: "Modifier la fiche", icon: Edit, onSelect: () => setEditOpen(true) },
                {
                  label: "Copier le domaine",
                  icon: Copy,
                  onSelect: () => {
                    if (!company.domain) return toast.error("Aucun domaine renseigné");
                    copyText(company.domain, "Domaine");
                  },
                },
                {
                  label: "Supprimer l'entreprise",
                  icon: Trash2,
                  tone: "danger",
                  separatorBefore: true,
                  onSelect: () => {
                    if (!confirm(`Supprimer ${company.name} ? Les contacts liés seront conservés.`))
                      return;
                    deleteCompany(company.id);
                    addActivity("Entreprise supprimée", company.name);
                    toast.success("Entreprise supprimée");
                    navigate({ to: "/app/companies" });
                  },
                },
              ]}
            />
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1100px] pb-10">
        <header
          ref={logoDrop.ref}
          className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-4 [&>div]:min-w-[min(100%,16rem)] [&>div]:flex-1"
          onContextMenu={ctx.bind({ type: "hero" }).onContextMenu}
        >
          <button
            type="button"
            onClick={openLogoCropper}
            onContextMenu={ctx.bind({ type: "logo" }).onContextMenu}
            aria-label="Changer le logo"
            title="Changer le logo"
            className="group/logo relative shrink-0 rounded-xl"
          >
            {company.companyLogoUrl ? (
              <img
                src={company.companyLogoUrl}
                alt={company.name}
                draggable={false}
                className="size-20 rounded-xl object-cover ring-1 ring-border"
              />
            ) : (
              <CompanyLogo name={company.name} domain={company.domain} size={80} rounded="lg" />
            )}
            <span
              aria-hidden
              className="pointer-events-none absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full border border-border bg-background opacity-0 transition-opacity group-hover/logo:opacity-100"
            >
              <Edit className="size-3.5" />
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-3xl italic md:text-4xl">{company.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {[
                known(company.industry),
                known(company.location),
                employees > 0 ? `${employees.toLocaleString("fr-FR")} employés` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "Informations à compléter"}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone={intent === "hot" ? "primary" : intent === "warm" ? "warning" : "muted"}>
                Intention {intentLabels[intent].toLowerCase()}
              </Badge>
            </div>
          </div>
        </header>

        <div className="flex flex-wrap items-start gap-x-12 gap-y-8">
          <div className="min-w-0 flex-[999_1_34rem] space-y-8">
            <section className="section-atelier space-y-3 p-4 md:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="section-atelier__title text-base">Notes</h2>
                <button
                  onClick={() => setNotesEditOpen(true)}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                  title="Modifier les notes"
                  aria-label="Modifier les notes"
                >
                  <Pencil className="size-4" />
                </button>
              </div>
              {company.description && (
                <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                  {company.description}
                </p>
              )}
              <div
                onContextMenu={ctx.bind({ type: "notes" }).onContextMenu}
                className="max-w-prose whitespace-pre-line text-sm leading-relaxed"
              >
                {company.notes?.trim() || (
                  <button
                    type="button"
                    onClick={() => setNotesEditOpen(true)}
                    className="text-left text-muted-foreground hover:text-foreground"
                  >
                    Ajouter le contexte, les enjeux, la prochaine étape…
                  </button>
                )}
              </div>
            </section>

            <section>
              <div role="tablist" className="flex gap-6 border-b border-border">
                {(["contacts", "activity"] as const).map((tab) => {
                  const label = tab === "contacts" ? "Contacts" : "Activité";
                  const count = tab === "contacts" ? linkedContacts.length : companyActivity.length;
                  const active = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab)}
                      className={cn(
                        "relative inline-flex items-center gap-2 py-3 text-sm font-medium transition-colors",
                        active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                      {count > 0 && (
                        <span className="text-xs font-normal tabular-nums text-muted-foreground">
                          {count}
                        </span>
                      )}
                      {active && (
                        <span
                          aria-hidden
                          className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="pt-2">
                {activeTab === "contacts" && (
                  <ContactsTab
                    contacts={linkedContacts}
                    onCreate={handleCreateContact}
                    onOpen={(id) => navigate({ to: "/app/people/$id", params: { id } })}
                  />
                )}
                {activeTab === "activity" && <ActivityTab activities={companyActivity} />}
              </div>
            </section>
          </div>

          <aside className="space-y-6 min-w-0 flex-[1_1_18rem] self-start @container lg:sticky lg:top-20">
            <AsideBlock title="Informations">
              <dl className="space-y-2 text-sm">
                <Row label="Secteur" value={known(company.industry)} />
                <Row label="Ville" value={known(company.location)} />
                <Row
                  label="Effectif"
                  value={employees > 0 ? employees.toLocaleString("fr-FR") : null}
                />
                <Row label="Taille" value={known(company.size)} />
                <Row label="Chiffre d'affaires" value={known(company.revenue)} />
              </dl>
            </AsideBlock>

            <AsideBlock title="Coordonnées">
              <ul className="space-y-2 text-sm">
                {company.domain && (
                  <li
                    onContextMenu={ctx.bind({ type: "domain" }).onContextMenu}
                    className="group flex items-center gap-2"
                  >
                    <Globe className="size-4 shrink-0 text-muted-foreground" />
                    <a
                      href={company.website || `https://${company.domain}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1 truncate hover:underline"
                    >
                      {company.domain}
                    </a>
                    <button
                      onClick={() => copyText(company.domain!, "Domaine")}
                      className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-surface group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label="Copier le domaine"
                      title="Copier le domaine"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </li>
                )}
                {linkedinUrl && (
                  <li onContextMenu={ctx.bind({ type: "linkedin" }).onContextMenu}>
                    <a
                      href={linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 hover:underline"
                    >
                      <Linkedin className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">LinkedIn</span>
                      <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                )}
                {!company.domain && !linkedinUrl && (
                  <li>
                    <button
                      type="button"
                      onClick={() => setEditOpen(true)}
                      className="text-xs text-primary hover:underline"
                    >
                      Ajouter des coordonnées
                    </button>
                  </li>
                )}
              </ul>
            </AsideBlock>

            <TagsSection
              company={company}
              onAdd={addTag}
              onRemove={removeTag}
              onContext={ctx.bind}
            />
          </aside>
        </div>
      </div>

      <EditCompanyDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        company={company}
        onSave={(patch) => {
          updateCompany(company.id, patch);
          addActivity("Entreprise modifiée", company.name);
          toast.success("Entreprise mise à jour");
          setEditOpen(false);
        }}
      />

      <ComposeEmailDialog
        open={composeOpen}
        onOpenChange={setComposeOpen}
        company={company}
        contacts={linkedContacts}
        onSend={handleSendEmail}
      />

      <NotesEditDialog
        open={notesEditOpen}
        onOpenChange={setNotesEditOpen}
        value={company.notes ?? ""}
        onSave={(v) => {
          saveNotes(v);
          setNotesEditOpen(false);
        }}
      />

      <input
        ref={logoInputRef}
        type="file"
        accept="image/*,image/svg+xml,.svg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const result = typeof reader.result === "string" ? reader.result : "";
            if (result) {
              setLogoCropSrc(result);
              setLogoCropOpen(true);
            }
          };
          reader.readAsDataURL(file);
          e.target.value = "";
        }}
      />

      <ImageCropperDialog
        open={logoCropOpen}
        onOpenChange={(v) => {
          setLogoCropOpen(v);
          if (!v) setLogoCropSrc("");
        }}
        src={logoCropSrc}
        shape="rounded"
        defaultBackground="transparent"
        allowBackgroundChoice
        onSave={(url) => {
          updateCompany(company.id, { companyLogoUrl: url });
          addActivity("Logo modifié", company.name);
          toast.success("Logo mis à jour");
          setLogoCropSrc("");
        }}
      />

      {ctx.state && contextSections.length > 0 && (
        <ContextMenu
          open
          position={{ x: ctx.state.x, y: ctx.state.y }}
          onClose={ctx.close}
          sections={contextSections}
        />
      )}
    </>
  );
}

// Une valeur vide ou « · » est traitée comme non renseignée.
const known = (v?: string | null) => (v && v.trim() && v.trim() !== "—" ? v : null);

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn("break-words text-right tabular-nums", !value && "text-muted-foreground")}>
        {value ?? "Non renseigné"}
      </dd>
    </div>
  );
}

function AsideBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border pt-6 first:border-t-0 first:pt-0">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function ContactsTab({
  contacts,
  onCreate,
  onOpen,
}: {
  contacts: any[];
  onCreate: () => void;
  onOpen: (id: string) => void;
}) {
  if (contacts.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted-foreground mb-3">Aucun contact pour cette entreprise.</p>
        <button
          onClick={onCreate}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] font-medium hover:bg-surface/70 transition-colors"
        >
          <Plus className="size-4" /> Ajouter un contact
        </button>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {contacts.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            onClick={() => onOpen(c.id)}
            className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-surface/70"
          >
            {c.avatarUrl ? (
              <img src={c.avatarUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" />
            ) : (
              <LetterAvatar name={c.name} size={36} shape="circle" />
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium truncate">{c.name}</p>
                {typeof c.score === "number" && (
                  <span className="shrink-0 rounded px-1.5 py-0.5 bg-primary/10 text-primary text-xs font-medium tabular-nums">
                    {c.score.toFixed(1)}
                  </span>
                )}
              </div>
              {c.title && <p className="text-xs text-muted-foreground truncate">{c.title}</p>}
              {(c.email || c.phone) && (
                <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                  {c.email && <Mail className="size-3.5" />}
                  {c.phone && <span className="tabular-nums">{c.phone}</span>}
                </div>
              )}
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

function ActivityTab({
  activities,
}: {
  activities: { id: string; label: string; detail: string; time: string }[];
}) {
  if (activities.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted-foreground">Aucune activité pour l'instant.</p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {activities.map((a) => (
        <li key={a.id} className="flex items-start justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{a.label}</p>
            <p className="text-xs text-muted-foreground">{a.detail.replace(/ · /g, " · ")}</p>
          </div>
          <p className="shrink-0 text-xs text-muted-foreground">{a.time}</p>
        </li>
      ))}
    </ul>
  );
}

function TagsSection({
  company,
  onAdd,
  onRemove,
  onContext,
}: {
  company: any;
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
  onContext: (payload: CtxPayload) => any;
}) {
  const { companies } = useAppStore();
  const tags: string[] = company.tags ?? [];

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const c of companies) {
      for (const t of c.tags ?? []) set.add(t);
    }
    return Array.from(set).sort();
  }, [companies]);

  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTags
      .filter((t) => !tags.includes(t))
      .filter((t) => (q ? t.toLowerCase().includes(q) : true))
      .slice(0, 8);
  }, [allTags, tags, query]);

  const canCreate =
    query.trim().length > 0 &&
    !tags.includes(query.trim()) &&
    !allTags.some((t) => t.toLowerCase() === query.trim().toLowerCase());

  return (
    <AsideBlock title="Tags">
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => (
          <span
            key={t}
            onContextMenu={onContext({ type: "tag", tag: t }).onContextMenu}
            className="inline-flex items-center gap-1 rounded-full bg-secondary/60 py-0.5 pl-2.5 pr-1 text-xs text-foreground cursor-context-menu"
          >
            <span className="truncate">{t}</span>
            <button
              onClick={() => onRemove(t)}
              className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-destructive/15 hover:text-destructive transition-colors"
              aria-label={`Retirer ${t}`}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}

        <Popover open={addOpen} onOpenChange={setAddOpen}>
          <PopoverTrigger asChild>
            <button className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <Plus className="size-3" /> Ajouter
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-0">
            <div className="border-b border-border px-3 py-2">
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher ou créer…"
                className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim()) {
                    onAdd(query.trim());
                    setQuery("");
                    setAddOpen(false);
                  }
                }}
              />
            </div>

            <ul className="max-h-56 overflow-y-auto p-1">
              {suggestions.length === 0 && !canCreate && (
                <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                  {query.trim() ? "Aucun tag correspondant." : "Aucun tag existant."}
                </li>
              )}
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    onClick={() => {
                      onAdd(s);
                      setQuery("");
                      setAddOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface"
                  >
                    <TagIcon className="size-3 shrink-0 text-muted-foreground" />
                    <span className="truncate flex-1">{s}</span>
                  </button>
                </li>
              ))}
              {canCreate && (
                <li className="mt-1 border-t border-border pt-1">
                  <button
                    onClick={() => {
                      onAdd(query.trim());
                      setQuery("");
                      setAddOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-primary transition-colors hover:bg-primary/10"
                  >
                    <Plus className="size-3 shrink-0" />
                    <span className="truncate">Créer « {query.trim()} »</span>
                  </button>
                </li>
              )}
            </ul>
          </PopoverContent>
        </Popover>
      </div>
    </AsideBlock>
  );
}

function ComposeEmailDialog({
  open,
  onOpenChange,
  company,
  contacts,
  onSend,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  company: any;
  contacts: any[];
  onSend: (subject: string, body: string) => void;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const contact = contacts.find((c) => c.email);

  useEffect(() => {
    if (!open) return;
    setSubject("");
    setBody(`Bonjour ${contact?.name?.split(" ")[0] ?? ""},\n\n\n\nBien à vous,\nUtilisateur`);
  }, [open, contact?.name]);

  const submit = () => {
    if (!subject.trim()) {
      toast.error("Objet requis");
      return;
    }
    onSend(subject.trim(), body);
    setSubject("");
    setBody("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Nouveau message</DialogTitle>
          <DialogDescription>
            À {contact?.email || "aucun contact avec e-mail"} · {company.name}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label className="text-[13px] font-medium">Objet</label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Objet de l'e-mail"
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div>
            <label className="text-[13px] font-medium">Message</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={10}
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/20 min-h-[200px]"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <button
            onClick={() => onOpenChange(false)}
            className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium hover:bg-surface/70 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={submit}
            disabled={!subject.trim() || !contact?.email}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-4 text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            <Send className="size-4" /> Envoyer
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NotesEditDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  value: string;
  onSave: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Notes d'approche</DialogTitle>
          <DialogDescription>Contexte, objections, prochaines étapes.</DialogDescription>
        </DialogHeader>

        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={12}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/20 min-h-[220px]"
          placeholder="Notes internes, contexte, objections…"
        />

        <DialogFooter>
          <button
            onClick={() => onOpenChange(false)}
            className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium hover:bg-surface/70 transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={() => onSave(draft)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-4 text-sm font-medium hover:bg-primary/90 transition-colors"
          >
            <Save className="size-4" /> Enregistrer
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
