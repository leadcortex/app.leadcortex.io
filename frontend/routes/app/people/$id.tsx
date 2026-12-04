// frontend/routes/app/people/$id.tsx

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useDropTarget } from "@/hooks/use-drop-target";
import { Badge } from "@/components/common/ui-primitives";
import { useAppStore } from "@/lib/state/store";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarDays,
  CheckCircle2,
  CircleDot,
  Clock,
  Copy,
  Edit,
  Globe,
  Mic,
  ExternalLink,
  FileText,
  Linkedin,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  Pencil,
  Plus,
  Radio,
  Save,
  Send,
  Sparkles,
  Star,
  Tag as TagIcon,
  Trash2,
  Users,
  X,
} from "@/components/icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DetailViewSkeleton } from "@/components/skeletons";
import { WhyNowBadge } from "@/components/people/why-now-badge";
import { ActionMenu } from "@/components/common/action-menu";
import { CompanyLogo } from "@/components/company-logo";
import { LetterAvatar } from "@/components/ui/letter-avatar";
import { ScoreStepper } from "@/components/ui/score-stepper";
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog";
import { SearchSelect } from "@/components/common/search-select";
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
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import { EditPeopleDialog } from "@/components/people/edit-people-dialog";
import { CallDialog } from "@/components/people/call-dialog";
import { ScheduleDialog } from "@/components/people/schedule-dialog";
import { stageLabels } from "@/lib/people/helpers";
import { safeHref } from "@/lib/people/safe-link";
import { useLeadActivities, type NewActivity } from "@/lib/people/use-lead-activities";
import {
  dateInputToIso,
  formatFollowUp,
  isDueForFollowUp,
  isoToDateInput,
} from "@/lib/people/follow-up";
import type { LeadActivity } from "@shared/domain/lead";
import { cn } from "@/lib/core/utils";

export const Route = createFileRoute("/app/people/$id")({
  head: () => ({ meta: [{ title: "Prospect · LeadCortex" }] }),
  pendingComponent: () => <DetailViewSkeleton />,
  component: PeopleDetailPage,
});

type CtxPayload =
  | { type: "hero" }
  | { type: "avatar" }
  | { type: "logo" }
  | { type: "email" }
  | { type: "phone" }
  | { type: "signal" }
  | { type: "stage" }
  | { type: "linkedin" }
  | { type: "company" }
  | { type: "tag"; tag: string }
  | { type: "task"; taskId: string }
  | { type: "notes" };

function PeopleDetailPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const store = useAppStore();
  const {
    leads,
    leadsStatus,
    companies,
    emails,
    toggleLeadSaved,
    addActivity,
    updateLead,
    trashLeads,
    restoreLeads,
  } = store;

  const lead = useMemo(() => leads.find((l) => l.id === id), [leads, id]);
  const linkedCompany = useMemo(
    () =>
      lead
        ? companies.find((c) => c.name.trim().toLowerCase() === lead.company.trim().toLowerCase())
        : undefined,
    [companies, lead],
  );

  const [editOpen, setEditOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [scoreEditOpen, setScoreEditOpen] = useState(false);
  const [notesEditOpen, setNotesEditOpen] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [avatarCropOpen, setAvatarCropOpen] = useState(false);
  const [avatarCropSrc, setAvatarCropSrc] = useState("");
  const [logoCropOpen, setLogoCropOpen] = useState(false);
  const [logoCropSrc, setLogoCropSrc] = useState("");

  const [activeTab, setActiveTab] = useState<"activity" | "emails">("activity");

  const ctx = useContextMenu<CtxPayload>({});

  const journal = useLeadActivities(lead?.id);
  const leadTasks = journal.activities.filter((a) => a.kind === "task");
  const openTasks = leadTasks.filter((t) => !t.doneAt);
  const logActivity = async (activity: NewActivity) => Boolean(await journal.add(activity));

  // Suppression : corbeille, avec annulation possible.
  const removeLead = async () => {
    if (!lead) return;
    const ids = await trashLeads([lead.id]);
    if (ids.length === 0) return;
    addActivity("Prospect supprimé", lead.name);
    toast.success(`${lead.name} mis à la corbeille`, {
      action: { label: "Annuler", onClick: () => void restoreLeads(ids) },
    });
    navigate({ to: "/app/people" });
  };

  const leadEmails = useMemo(() => {
    if (!lead) return [];
    const name = lead.name.toLowerCase();
    const email = (lead.email ?? "").toLowerCase();
    return emails.filter((e) => {
      const from = e.from.toLowerCase();
      const to = (e.to ?? []).map((t) => t.toLowerCase());
      return (
        from.includes(email) ||
        from.includes(name) ||
        to.some((t) => t.includes(email) || t.includes(name))
      );
    });
  }, [emails, lead]);

  const openAvatarCropper = () => {
    if (lead?.avatarUrl) {
      setAvatarCropSrc(lead.avatarUrl);
      setAvatarCropOpen(true);
    } else {
      avatarInputRef.current?.click();
    }
  };

  // Une image glissée sur la fiche devient la photo du prospect (ou le logo, sur l'encart Entreprise).
  const avatarDrop = useDropTarget({
    label: "comme photo du prospect",
    track: false,
    accept: "image/*,.svg",
    single: true,
    onFiles: ([file]) =>
      file &&
      ((file: File) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string" && reader.result) {
            setAvatarCropSrc(reader.result);
            setAvatarCropOpen(true);
          }
        };
        reader.readAsDataURL(file);
      })(file),
  });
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

  const openLogoCropper = () => {
    if (lead?.companyLogoUrl) {
      setLogoCropSrc(lead.companyLogoUrl);
      setLogoCropOpen(true);
    } else {
      logoInputRef.current?.click();
    }
  };

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    toast.success(`${label} copié`);
  };

  const addTag = (tag: string) => {
    if (!lead) return;
    const clean = tag.trim();
    if (!clean) return;
    const current = lead.tags ?? [];
    if (current.includes(clean)) {
      toast.info("Ce tag existe déjà");
      return;
    }
    updateLead(lead.id, { tags: [...current, clean] });
    addActivity("Tag ajouté", `${lead.name} · ${clean}`);
    toast.success(`Tag « ${clean} » ajouté`);
  };

  const removeTag = (tag: string) => {
    if (!lead) return;
    const current = lead.tags ?? [];
    updateLead(lead.id, { tags: current.filter((t) => t !== tag) });
    addActivity("Tag retiré", `${lead.name} · ${tag}`);
    toast.success(`Tag « ${tag} » retiré`);
  };

  const updateSignal = (signal: string) => {
    if (!lead) return;
    updateLead(lead.id, { signal: signal || undefined });
    addActivity("Signal mis à jour", `${lead.name} · ${signal || "aucun"}`);
    toast.success(signal ? "Signal mis à jour" : "Signal retiré");
  };

  const saveNotes = (notes: string) => {
    if (!lead) return;
    updateLead(lead.id, { notes });
    addActivity("Notes mises à jour", lead.name);
  };

  const updateScore = (score: string) => {
    if (!lead) return;
    const value = score === "" ? null : Number(score);
    updateLead(lead.id, { score: value });
    addActivity("Score mis à jour", `${lead.name} · ${value ?? "aucun"}`);
  };

  const [composeDraft, setComposeDraft] = useState<{ subject: string; body: string } | null>(null);
  // Ouvre la messagerie de l'utilisateur (mailto:) puis note l'email sur la fiche.
  const handleSendEmail = (subject: string, body: string) => {
    if (!lead) return;
    if (!lead.email) {
      toast.error("Aucun email renseigné pour ce prospect");
      return;
    }
    const href = `mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent(
      subject,
    )}&body=${encodeURIComponent(body)}`;
    window.location.href = href.slice(0, 8000);
    void logActivity({ kind: "email", title: subject, body });
    addActivity("Email préparé", `À ${lead.name} · ${subject}`);
    setComposeOpen(false);
  };
  const openCompose = (draft: { subject: string; body: string } | null = null) => {
    setComposeDraft(draft);
    setComposeOpen(true);
  };

  if (!lead && (leadsStatus === "loading" || leadsStatus === "idle")) {
    return <DetailViewSkeleton />;
  }

  if (!lead) {
    return (
      <div className="mx-auto w-full max-w-[1400px] p-4 md:p-8 text-center">
        <div className="mx-auto max-w-md rounded-xl border border-border bg-card p-6 md:p-8">
          <AlertCircle className="size-10 md:size-12 mx-auto text-muted-foreground mb-3 md:mb-4" />
          <h2 className="text-xl font-semibold">Prospect introuvable</h2>
          <p className="text-muted-foreground text-xs md:text-sm mt-2">
            Ce prospect n'existe pas ou a été supprimé.
          </p>
          <Link
            to="/app/people"
            className="inline-flex items-center gap-2 mt-4 md:mt-6 text-xs md:text-sm text-primary hover:underline"
          >
            <ArrowLeft className="size-3.5 md:size-4" /> Retour à la liste
          </Link>
        </div>
      </div>
    );
  }

  const score = lead.score ?? 0;
  const linkedinUrl = safeHref(lead.linkedin);
  const websiteUrl = safeHref(lead.website);
  const openCompany = () =>
    linkedCompany
      ? navigate({ to: "/app/companies/$id", params: { id: linkedCompany.id } })
      : navigate({ to: "/app/companies" });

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
                onSelect: () => copyText(lead.name, "Nom"),
              },
              {
                id: "copy-email",
                label: "Copier l'email",
                icon: Copy,
                onSelect: () => {
                  if (!lead.email) return toast.error("Aucun email");
                  copyText(lead.email, "Email");
                },
                disabled: !lead.email,
              },
              {
                id: "delete-hero",
                label: "Supprimer le prospect",
                icon: Trash2,
                tone: "danger",
                separatorBefore: true,
                onSelect: () => void removeLead(),
              },
            ],
          });
        } else if (p.type === "stage") {
          const stageOptions = [
            { value: "new", label: "Nouveau" },
            { value: "contacted", label: "Contacté" },
            { value: "replied", label: "Répondu" },
            { value: "meeting", label: "Rendez-vous" },
            { value: "won", label: "Gagné" },
            { value: "lost", label: "Perdu" },
          ] as const;
          sections.push({
            id: "stage",
            label: "Changer l'étape",
            items: stageOptions.map((st) => ({
              id: `stage-${st.value}`,
              label: st.label,
              icon: lead.stage === st.value ? CheckCircle2 : CircleDot,
              onSelect: () => {
                updateLead(lead.id, { stage: st.value });
                addActivity("Étape changée", `${lead.name} → ${st.label}`);
                toast.success(`Étape : ${st.label}`);
              },
            })),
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
        } else if (p.type === "company") {
          sections.push({
            id: "company",
            items: [
              {
                id: "copy-company",
                label: "Copier le nom",
                icon: Copy,
                onSelect: () => copyText(lead.company, "Nom"),
              },
              {
                id: "open-company",
                label: linkedCompany ? "Ouvrir la fiche entreprise" : "Voir les entreprises",
                icon: Building2,
                onSelect: openCompany,
              },
            ],
          });
        } else if (p.type === "avatar") {
          sections.push({
            id: "avatar",
            items: [
              {
                id: "change-avatar",
                label: lead.avatarUrl ? "Changer la photo" : "Ajouter une photo",
                icon: Edit,
                onSelect: openAvatarCropper,
              },
              ...(lead.avatarUrl
                ? [
                    {
                      id: "remove-avatar",
                      label: "Supprimer la photo",
                      icon: Trash2,
                      tone: "danger" as const,
                      onSelect: () => {
                        updateLead(lead.id, { avatarUrl: undefined });
                        toast.success("Photo supprimée");
                      },
                    },
                  ]
                : []),
            ],
          });
        } else if (p.type === "logo") {
          sections.push({
            id: "logo",
            items: [
              {
                id: "change-logo",
                label: lead.companyLogoUrl ? "Changer le logo" : "Ajouter un logo",
                icon: Edit,
                onSelect: openLogoCropper,
              },
              ...(lead.companyLogoUrl
                ? [
                    {
                      id: "remove-logo",
                      label: "Supprimer le logo",
                      icon: Trash2,
                      tone: "danger" as const,
                      onSelect: () => {
                        updateLead(lead.id, { companyLogoUrl: undefined });
                        toast.success("Logo supprimé");
                      },
                    },
                  ]
                : []),
            ],
          });
        } else if (p.type === "email" && lead.email) {
          sections.push({
            id: "email",
            items: [
              {
                id: "copy-email",
                label: "Copier l'email",
                icon: Copy,
                onSelect: () => copyText(lead.email!, "Email"),
              },
              {
                id: "send-email",
                label: "Envoyer un email",
                icon: Send,
                onSelect: () => openCompose(),
              },
            ],
          });
        } else if (p.type === "phone" && lead.phone) {
          sections.push({
            id: "phone",
            items: [
              {
                id: "copy-phone",
                label: "Copier le téléphone",
                icon: Copy,
                onSelect: () => copyText(lead.phone!, "Téléphone"),
              },
              {
                id: "call",
                label: "Appeler",
                icon: PhoneCall,
                onSelect: () => setCallOpen(true),
              },
            ],
          });
        } else if (p.type === "signal") {
          sections.push({
            id: "signal",
            items: [
              {
                id: "change-signal",
                label: "Modifier le signal",
                icon: Edit,
                onSelect: () => {
                  const next = window.prompt(
                    "Nouveau signal (laisser vide pour supprimer)",
                    lead.signal ?? "",
                  );
                  if (next !== null) updateSignal(next.trim());
                },
              },
              {
                id: "remove-signal",
                label: "Supprimer le signal",
                icon: Trash2,
                tone: "danger",
                onSelect: () => updateSignal(""),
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
        } else if (p.type === "task") {
          const task = leadTasks.find((t) => t.id === p.taskId);
          if (task) {
            sections.push({
              id: "task",
              items: [
                {
                  id: "toggle-task",
                  label: task.doneAt ? "Marquer à faire" : "Marquer terminée",
                  icon: task.doneAt ? CircleDot : CheckCircle2,
                  onSelect: () => void journal.setDone(task.id, !task.doneAt),
                },
                {
                  id: "delete-task",
                  label: "Supprimer la tâche",
                  icon: Trash2,
                  tone: "danger",
                  separatorBefore: true,
                  onSelect: () => void journal.remove(task.id),
                },
              ],
            });
          }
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
              ...(lead.notes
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
      <div className="sticky top-0 z-30 -mx-4 mb-6 border-b border-border bg-background/90 px-4 py-2 backdrop-blur-xl md:-mx-8 md:px-8">
        <div className="flex items-center gap-2">
          <Link
            to="/app/people"
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
            aria-label="Retour aux prospects"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <span className="hidden min-w-0 truncate text-sm font-medium md:inline">{lead.name}</span>

          <div className="flex-1" />

          <div className="flex items-center gap-2">
            <button
              onClick={() => openCompose()}
              disabled={!lead.email}
              title={!lead.email ? "Aucun email renseigné" : undefined}
              className="inline-flex h-8 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="size-3.5" />
              <span className="hidden xl:inline">Email</span>
            </button>
            <button
              onClick={() => setCallOpen(true)}
              disabled={!lead.phone}
              title={!lead.phone ? "Aucun numéro renseigné" : undefined}
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-border px-3 text-xs transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PhoneCall className="size-3.5" />
              <span className="hidden xl:inline">Appeler</span>
            </button>
            <button
              onClick={() => setScheduleOpen(true)}
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-border px-3 text-xs transition-colors hover:bg-surface"
            >
              <CalendarDays className="size-3.5" />
              <span className="hidden xl:inline">Planifier</span>
            </button>
            <button
              onClick={() => {
                toggleLeadSaved(lead.id);
                toast.success(lead.saved ? "Retiré des favoris" : "Ajouté aux favoris");
              }}
              className={cn(
                "grid size-8 place-items-center rounded-lg transition-colors hover:bg-surface",
                lead.saved ? "text-primary" : "text-muted-foreground",
              )}
              aria-label={lead.saved ? "Retirer des favoris" : "Ajouter aux favoris"}
              title={lead.saved ? "Retirer des favoris" : "Ajouter aux favoris"}
            >
              <Star className={cn("size-4", lead.saved && "fill-primary")} />
            </button>
            <ActionMenu
              items={[
                { label: "Modifier la fiche", icon: Edit, onSelect: () => setEditOpen(true) },
                {
                  label: "Copier l'email",
                  icon: Copy,
                  onSelect: () => {
                    if (!lead.email) return toast.error("Aucun email renseigné");
                    copyText(lead.email, "Email");
                  },
                },
                {
                  label: "Supprimer le prospect",
                  icon: Trash2,
                  tone: "danger",
                  separatorBefore: true,
                  onSelect: () => void removeLead(),
                },
              ]}
            />
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1100px] pb-10">
        <header
          ref={avatarDrop.ref}
          className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-4 [&>div]:min-w-[min(100%,16rem)] [&>div]:flex-1"
          onContextMenu={ctx.bind({ type: "hero" }).onContextMenu}
        >
          <button
            type="button"
            onClick={openAvatarCropper}
            onContextMenu={ctx.bind({ type: "avatar" }).onContextMenu}
            aria-label="Changer la photo du prospect"
            title="Changer la photo"
            className="group/avatar relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {lead.avatarUrl ? (
              <img
                src={lead.avatarUrl}
                alt={lead.name}
                draggable={false}
                className="size-20 rounded-full object-cover"
              />
            ) : (
              <LetterAvatar name={lead.name} size={80} shape="circle" />
            )}
            <span
              aria-hidden
              className="pointer-events-none absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full border border-border bg-background opacity-0 transition-opacity group-hover/avatar:opacity-100"
            >
              <Edit className="size-3.5" />
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="break-words font-display text-3xl italic md:text-4xl">{lead.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {lead.title}
              {" · "}
              <button
                type="button"
                onClick={openCompany}
                onContextMenu={ctx.bind({ type: "company" }).onContextMenu}
                className="font-medium text-foreground hover:underline"
              >
                {lead.company}
              </button>
              {lead.location && lead.location !== "—" && <> · {lead.location}</>}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className="inline-flex cursor-context-menu"
                onContextMenu={ctx.bind({ type: "stage" }).onContextMenu}
                title="Clic droit pour changer l'étape"
              >
                <Badge tone={lead.stage === "won" ? "success" : "primary"}>
                  {stageLabels[lead.stage ?? "new"] ?? lead.stage ?? "Nouveau"}
                </Badge>
              </span>
              {lead.company && <WhyNowBadge companyName={lead.company} />}
              {lead.signal && (
                <button
                  onClick={() => {
                    const next = window.prompt(
                      "Modifier le signal (vide pour supprimer)",
                      lead.signal ?? "",
                    );
                    if (next !== null) updateSignal(next.trim());
                  }}
                  onContextMenu={ctx.bind({ type: "signal" }).onContextMenu}
                  className="inline-flex items-center gap-1 rounded-full bg-warning/14 px-2 py-0.5 text-xs font-medium text-warning transition-colors hover:bg-warning/20"
                >
                  <Radio className="size-3" />
                  {lead.signal}
                </button>
              )}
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
                  aria-label="Modifier les notes"
                  title="Modifier les notes"
                >
                  <Pencil className="size-4" />
                </button>
              </div>
              <div
                onContextMenu={ctx.bind({ type: "notes" }).onContextMenu}
                className="whitespace-pre-line text-sm leading-relaxed"
              >
                {lead.notes?.trim() || (
                  <button
                    type="button"
                    onClick={() => setNotesEditOpen(true)}
                    className="text-left text-muted-foreground hover:text-foreground"
                  >
                    Ajouter le contexte, les objections, la prochaine étape…
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={() => {
                    const body = `Bonjour ${lead.name.split(" ")[0]},\n\n${
                      lead.signal
                        ? `J'ai vu que ${lead.company} ${lead.signal.toLowerCase()}, félicitations !`
                        : `J'ai vu que ${lead.company} évolue dans votre secteur.`
                    }\n\n${lead.notes || "Seriez-vous disponible pour un échange de 20 minutes ?"}\n\nBien à vous,\nUtilisateur`;
                    openCompose({
                      subject: lead.signal
                        ? `${lead.signal} : un échange rapide ?`
                        : "Échange rapide ?",
                      body,
                    });
                  }}
                  disabled={!lead.email}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sparkles className="size-3.5 text-primary" /> Préparer un email
                </button>
                <button
                  onClick={() => setCallOpen(true)}
                  disabled={!lead.phone}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Mic className="size-3.5" /> Noter un appel
                </button>
              </div>
            </section>

            <section>
              <div role="tablist" className="flex gap-6 border-b border-border">
                {(["activity", "emails"] as const).map((tab) => {
                  const label = tab === "activity" ? "Activité" : "Emails";
                  const count = tab === "activity" ? journal.activities.length : leadEmails.length;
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
                {activeTab === "activity" && (
                  <ActivityTab
                    activities={journal.activities}
                    status={journal.status}
                    onRetry={() => void journal.reload()}
                    onAddNote={(text) => logActivity({ kind: "note", title: "Note", body: text })}
                    onRemove={(id) => void journal.remove(id)}
                  />
                )}
                {activeTab === "emails" && (
                  <EmailsTab emails={leadEmails} onCompose={() => openCompose()} />
                )}
              </div>
            </section>
          </div>

          <aside className="space-y-6 min-w-0 flex-[1_1_18rem] self-start @container lg:sticky lg:top-20">
            <AsideBlock
              title="Score"
              action={
                <button
                  onClick={() => setScoreEditOpen(true)}
                  className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                  aria-label="Modifier le score"
                  title="Modifier le score"
                >
                  <Pencil className="size-4" />
                </button>
              }
            >
              <p className="text-sm text-muted-foreground">
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {lead.score != null ? lead.score.toFixed(1) : "-"}
                </span>{" "}
                / 10
              </p>
              <div className="h-1 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, score * 10)}%` }}
                />
              </div>
            </AsideBlock>

            <AsideBlock title="Coordonnées">
              <ul className="space-y-2 text-sm">
                {lead.email && (
                  <li
                    onContextMenu={ctx.bind({ type: "email" }).onContextMenu}
                    className="group flex items-center gap-2"
                  >
                    <Mail className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{lead.email}</span>
                    <button
                      onClick={() => copyText(lead.email!, "Email")}
                      className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-surface group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label="Copier l'email"
                      title="Copier l'email"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </li>
                )}
                {lead.phone && (
                  <li
                    onContextMenu={ctx.bind({ type: "phone" }).onContextMenu}
                    className="flex items-center gap-2"
                  >
                    <Phone className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate tabular-nums">{lead.phone}</span>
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
                {websiteUrl && (
                  <li>
                    <a
                      href={websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 hover:underline"
                    >
                      <Globe className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{lead.website}</span>
                    </a>
                  </li>
                )}
                {!lead.email && !lead.phone && !linkedinUrl && !websiteUrl && (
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

            <AsideBlock title="Entreprise">
              <div ref={logoDrop.ref} className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={openLogoCropper}
                  onContextMenu={ctx.bind({ type: "logo" }).onContextMenu}
                  aria-label="Changer le logo de l'entreprise"
                  title="Changer le logo"
                  className="shrink-0 rounded-lg"
                >
                  {lead.companyLogoUrl ? (
                    <img
                      src={lead.companyLogoUrl}
                      alt=""
                      draggable={false}
                      className="size-9 rounded-lg object-cover ring-1 ring-border"
                    />
                  ) : (
                    <CompanyLogo name={lead.company} size={36} rounded="lg" />
                  )}
                </button>
                <button type="button" onClick={openCompany} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-medium hover:underline">
                    {lead.company}
                  </span>
                  {lead.industry && lead.industry !== "—" && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {lead.industry}
                    </span>
                  )}
                </button>
              </div>
            </AsideBlock>

            <FollowUpSection
              value={lead.nextFollowUpAt}
              lastContactedAt={lead.lastContactedAt}
              onChange={(iso) => {
                updateLead(lead.id, { nextFollowUpAt: iso });
                if (iso) toast.success(`Relance prévue : ${formatFollowUp(iso).toLowerCase()}`);
              }}
            />

            <TagsSection lead={lead} onAdd={addTag} onRemove={removeTag} onContext={ctx.bind} />

            <NextActionsSection
              tasks={leadTasks}
              openTasks={openTasks}
              onToggle={(id, done) => void journal.setDone(id, done)}
              onDelete={(id) => void journal.remove(id)}
              onAdd={(task) => logActivity(task)}
              onContext={ctx.bind}
            />
          </aside>
        </div>
      </div>

      <EditPeopleDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        lead={lead}
        onSave={(patch) => {
          updateLead(lead.id, patch);
          addActivity("Prospect modifié", lead.name);
          toast.success("Prospect mis à jour");
          setEditOpen(false);
        }}
      />
      <CallDialog
        open={callOpen}
        onOpenChange={setCallOpen}
        lead={lead}
        onLogged={async ({ outcome, note }) => {
          const ok = await logActivity({ kind: "call", title: `Appel · ${outcome}`, body: note });
          if (ok) {
            addActivity("Appel noté", `${lead.name} · ${outcome}`);
            toast.success("Appel noté sur la fiche");
          }
          return ok;
        }}
      />
      <ScheduleDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        lead={lead}
        onScheduled={async ({ summary, startsAt, notes }) => {
          const ok = await logActivity({
            kind: "meeting",
            title: summary,
            body: notes,
            dueAt: startsAt,
          });
          if (ok) {
            addActivity("Rendez-vous planifié", `Avec ${lead.name} · ${summary}`);
            if (!lead.stage || lead.stage === "new" || lead.stage === "contacted") {
              updateLead(lead.id, { stage: "meeting" });
            }
          }
          return ok;
        }}
      />
      <ComposeEmailDialog
        open={composeOpen}
        onOpenChange={setComposeOpen}
        lead={lead}
        draft={composeDraft}
        onSend={handleSendEmail}
      />
      <ScoreEditDialog
        open={scoreEditOpen}
        onOpenChange={setScoreEditOpen}
        value={lead.score}
        onSave={updateScore}
      />
      <NotesEditDialog
        open={notesEditOpen}
        onOpenChange={setNotesEditOpen}
        value={lead.notes ?? ""}
        onSave={(v) => {
          saveNotes(v);
          setNotesEditOpen(false);
        }}
      />

      <input
        ref={avatarInputRef}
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
              setAvatarCropSrc(result);
              setAvatarCropOpen(true);
            }
          };
          reader.readAsDataURL(file);
          e.target.value = "";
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
        open={avatarCropOpen}
        onOpenChange={(v) => {
          setAvatarCropOpen(v);
          if (!v) setAvatarCropSrc("");
        }}
        src={avatarCropSrc}
        shape="circle"
        defaultBackground="surface"
        allowBackgroundChoice
        onSave={(url) => {
          updateLead(lead.id, { avatarUrl: url });
          addActivity("Photo modifiée", lead.name);
          toast.success("Photo mise à jour");
          setAvatarCropSrc("");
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
          updateLead(lead.id, { companyLogoUrl: url });
          addActivity("Logo modifié", lead.company);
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

const ACTIVITY_ICONS = {
  note: FileText,
  call: PhoneCall,
  email: Send,
  meeting: CalendarDays,
  task: CheckCircle2,
} as const;

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ActivityTab({
  activities,
  status,
  onRetry,
  onAddNote,
  onRemove,
}: {
  activities: LeadActivity[];
  status: "loading" | "ready" | "error";
  onRetry: () => void;
  onAddNote: (text: string) => Promise<boolean>;
  onRemove: (id: string) => void;
}) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSaving(true);
    if (await onAddNote(note.trim())) setNote("");
    setSaving(false);
  };

  return (
    <div className="space-y-3 pt-2">
      <form onSubmit={submit} className="flex gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={5000}
          placeholder="Ajouter une note au journal…"
          className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
        <button
          type="submit"
          disabled={saving || !note.trim()}
          className="h-10 shrink-0 rounded-lg border border-border px-3 text-sm hover:bg-surface disabled:opacity-50"
        >
          Ajouter
        </button>
      </form>

      {status === "error" ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Journal indisponible.{" "}
          <button type="button" onClick={onRetry} className="text-primary hover:underline">
            Réessayer
          </button>
        </p>
      ) : status === "loading" ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p>
      ) : activities.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Aucune activité pour l'instant.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {activities.map((a) => {
            const Icon = ACTIVITY_ICONS[a.kind] ?? CircleDot;
            return (
              <li key={a.id} className="group flex items-start gap-3 py-3">
                <div className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <Icon className="size-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{a.title}</p>
                  {a.body && (
                    <p className="whitespace-pre-line text-xs text-muted-foreground">{a.body}</p>
                  )}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {a.dueAt ? `Prévu le ${formatWhen(a.dueAt)}` : formatWhen(a.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(a.id)}
                  className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100"
                  aria-label="Supprimer du journal"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FollowUpSection({
  value,
  lastContactedAt,
  onChange,
}: {
  value?: string;
  lastContactedAt?: string;
  onChange: (iso: string | undefined) => void;
}) {
  const due = isDueForFollowUp({ nextFollowUpAt: value });
  return (
    <AsideBlock title="Prochaine relance">
      <div className="flex items-center gap-2">
        <input
          type="date"
          value={isoToDateInput(value)}
          onChange={(e) => onChange(dateInputToIso(e.target.value))}
          aria-label="Date de la prochaine relance"
          className={cn(
            "h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm",
            due ? "border-warning text-warning" : "border-border",
          )}
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="h-10 shrink-0 rounded-lg border border-border px-3 text-xs hover:bg-surface"
          >
            Fait
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {value ? formatFollowUp(value) : "Aucune relance prévue"}
        {lastContactedAt && ` · dernier contact le ${formatWhen(lastContactedAt)}`}
      </p>
    </AsideBlock>
  );
}

function EmailsTab({ emails, onCompose }: { emails: any[]; onCompose: () => void }) {
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          onClick={onCompose}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-[11px] hover:opacity-90 transition-opacity"
        >
          <Send className="size-3.5" /> Nouveau message
        </button>
      </div>

      {emails.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Aucun email échangé.</p>
      ) : (
        <ul className="divide-y divide-border">
          {emails.map((e) => {
            const isSent = e.status === "sent";
            return (
              <li key={e.id} className="flex items-start gap-3 py-3">
                <div
                  className={cn(
                    "size-8 rounded-full grid place-items-center shrink-0",
                    isSent ? "bg-primary/10 text-primary" : "bg-secondary",
                  )}
                >
                  {isSent ? <Send className="size-3.5" /> : <Mail className="size-3.5" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs md:text-sm font-medium truncate">{e.subject}</p>
                    <span className="shrink-0 text-xs text-muted-foreground">{e.time}</span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{e.preview}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function AsideBlock({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 border-t border-border pt-6 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          {title}
          {count != null && count > 0 && (
            <span className="ml-2 font-normal tabular-nums text-muted-foreground">{count}</span>
          )}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function TagsSection({
  lead,
  onAdd,
  onRemove,
  onContext,
}: {
  lead: any;
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
  onContext: (payload: CtxPayload) => any;
}) {
  const { leads } = useAppStore();
  const tags: string[] = lead.tags ?? [];

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) {
      for (const t of l.tags ?? []) set.add(t);
    }
    return Array.from(set).sort();
  }, [leads]);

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
      <div className="flex flex-wrap gap-1.5">
        {tags.map((t) => (
          <span
            key={t}
            onContextMenu={onContext({ type: "tag", tag: t }).onContextMenu}
            className="group/tag inline-flex items-center gap-1 rounded-full bg-secondary/60 px-2 py-0.5 text-xs text-foreground cursor-context-menu hover:bg-secondary transition-colors"
          >
            <span className="truncate">{t}</span>
            <button
              onClick={() => onRemove(t)}
              className="grid size-3 place-items-center rounded-full text-muted-foreground/60 hover:bg-destructive/15 hover:text-destructive transition-colors"
              aria-label={`Retirer ${t}`}
            >
              <X className="size-2.5" />
            </button>
          </span>
        ))}

        <Popover open={addOpen} onOpenChange={setAddOpen}>
          <PopoverTrigger asChild>
            <button className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-primary/40 hover:text-primary transition-colors">
              <Plus className="size-2.5" /> Ajouter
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
                <li className="px-3 py-4 text-center text-[11px] text-muted-foreground">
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

function NextActionsSection({
  tasks,
  openTasks,
  onToggle,
  onDelete,
  onAdd,
  onContext,
}: {
  tasks: LeadActivity[];
  openTasks: LeadActivity[];
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
  onAdd: (task: NewActivity) => Promise<boolean>;
  onContext: (payload: CtxPayload) => any;
}) {
  const addTask = (values: { title: string; dueDate?: string; description?: string }) =>
    void onAdd({
      kind: "task",
      title: values.title,
      body: values.description,
      dueAt: values.dueDate ? dateInputToIso(values.dueDate.slice(0, 10)) : undefined,
    }).then((ok) => ok && toast.success("Tâche ajoutée"));

  return (
    <AsideBlock title="Prochaines actions" count={openTasks.length}>
      {tasks.length === 0 ? (
        <div>
          <p className="mb-2 text-xs text-muted-foreground">Aucune action planifiée.</p>
          <TaskFormDialog
            trigger={
              <button className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                <Plus className="size-3" /> Créer une tâche
              </button>
            }
            onSubmit={addTask}
          />
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {openTasks.map((t) => (
              <div
                key={t.id}
                onContextMenu={onContext({ type: "task", taskId: t.id }).onContextMenu}
                className="group flex items-start gap-2 rounded-lg py-1 cursor-context-menu"
              >
                <button
                  onClick={() => onToggle(t.id, true)}
                  className="shrink-0 mt-0.5"
                  aria-label="Marquer terminée"
                >
                  <CircleDot className="size-3.5 text-muted-foreground hover:text-primary transition-colors" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-xs truncate">{t.title}</p>
                  {t.dueAt && (
                    <p className="text-xs text-muted-foreground truncate">
                      {formatFollowUp(t.dueAt)}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => onDelete(t.id)}
                  className="shrink-0 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-colors p-0.5"
                  aria-label="Supprimer"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}

            {openTasks.length === 0 && (
              <p className="text-xs text-muted-foreground">Toutes les actions sont terminées.</p>
            )}
          </div>

          <div className="mt-2">
            <TaskFormDialog
              trigger={
                <button className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                  <Plus className="size-3" /> Ajouter une action
                </button>
              }
              onSubmit={addTask}
            />
          </div>
        </>
      )}
    </AsideBlock>
  );
}

function ComposeEmailDialog({
  open,
  onOpenChange,
  lead,
  draft,
  onSend,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  lead: any;
  draft?: { subject: string; body: string } | null;
  onSend: (subject: string, body: string) => void;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  useEffect(() => {
    if (!open) return;
    setSubject(draft?.subject ?? "");
    setBody(draft?.body ?? `Bonjour ${lead.name.split(" ")[0]},\n\n\n\nBien à vous,`);
  }, [open, lead.name, draft]);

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
          <DialogTitle className="text-base font-semibold">Nouveau message</DialogTitle>
          <DialogDescription>
            {lead.name} · <span className="font-mono">{lead.email || "Aucun email"}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label className="text-[13px] font-medium text-foreground">Objet</label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Objet de l'email"
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div>
            <label className="text-[13px] font-medium text-foreground">Message</label>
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
            className="rounded-lg border border-border bg-background px-4 py-2 text-sm hover:bg-surface transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={submit}
            disabled={!subject.trim() || !lead.email}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-all"
          >
            <Send className="size-3.5" /> Ouvrir dans ma messagerie
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ScoreEditDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  value: number | null;
  onSave: (score: string) => void;
}) {
  const [draft, setDraft] = useState(value !== null ? String(value) : "");

  useEffect(() => {
    if (open) setDraft(value !== null ? String(value) : "");
  }, [open, value]);

  const submit = () => {
    onSave(draft);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">Modifier le score ICP</DialogTitle>
          <DialogDescription>
            Score de 0 à 10, utilisé pour prioriser les prospects.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <ScoreStepper
            value={draft}
            onChange={setDraft}
            min={0}
            max={10}
            step={0.5}
            placeholder="8.5"
          />
        </div>

        <DialogFooter>
          <button
            onClick={() => onOpenChange(false)}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs hover:bg-surface transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={submit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-xs hover:opacity-90 transition-opacity"
          >
            <Save className="size-3" /> Enregistrer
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
          <DialogTitle className="text-base font-semibold">Notes d'approche</DialogTitle>
          <DialogDescription>
            Notes internes, contexte, objections, prochaines étapes. Persistées sur la fiche.
          </DialogDescription>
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
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs hover:bg-surface transition-colors"
          >
            Annuler
          </button>
          <button
            onClick={() => onSave(draft)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-xs hover:opacity-90 transition-opacity"
          >
            <Save className="size-3" /> Enregistrer
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
