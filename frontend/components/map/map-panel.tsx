// frontend/components/map/map-panel.tsx
// Panneau de la Carte Lead : à gauche sur ordinateur, en bas sur téléphone.

import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { openAssistant } from "@/components/ai-assistant/assistant-bus";
import { FEATURES } from "@/lib/core/feature-flags";
import { cn } from "@/lib/core/utils";
import {
  googleMapsUrl,
  KIND_COLORS,
  KIND_LABELS,
  KIND_SINGULAR,
  type MapPoint,
  type PointKind,
} from "@/lib/map/map-points";
import { NAF_SECTION_KEYS, NAF_SECTIONS, type MapPlace, type NafSection } from "@shared/domain/map";
import type { Lead } from "@/lib/data/mock-data";
import type { MapZoneView } from "./map-canvas";

export type AiLogLine = {
  id: string;
  text: string;
  tone: "default" | "muted" | "working" | "done" | "error";
};

type Props = {
  isMobile: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  width: number;
  counts: Record<PointKind, number>;
  visible: Record<PointKind, boolean>;
  onToggle: (kind: PointKind) => void;
  section: NafSection | null;
  target: string;
  onSectionChange: (section: NafSection | null) => void;
  onSuggest: () => void;
  suggesting: boolean;
  canSuggest: boolean;
  onRunAi: (instruction: string) => void;
  aiRunning: boolean;
  aiLog: AiLogLine[];
  zones: MapZoneView[];
  results: { point: MapPoint; km: number }[];
  onSelect: (id: string) => void;
  onClear: () => void;
  selected: MapPoint | null;
  linkedLeads: Lead[];
  nearestOwn: { point: MapPoint; km: number } | null;
  onBack: () => void;
  onAdd: (place: MapPlace) => void;
  onSimilar: (point: MapPoint) => void;
  geocoding: boolean;
  unplaced: number;
  hasOwn: boolean;
};

const KINDS: PointKind[] = ["prospect", "company", "suggestion", "ai"];

function Dot({ kind, className }: { kind: PointKind; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full ring-2 ring-background",
        className,
      )}
      style={{ backgroundColor: KIND_COLORS[kind] }}
    />
  );
}

function formatKm(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)} km`;
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-[13px] font-medium text-muted-foreground">{children}</h3>;
}

function AiBox({ onRun, running }: { onRun: (text: string) => void; running: boolean }) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (value.length < 3 || running) return;
    onRun(value);
  };
  return (
    <form onSubmit={submit} className="relative">
      <Sparkles
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-primary"
      />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={300}
        placeholder="Ex. : agences web à Lyon et Grenoble"
        aria-label="Demande à l'IA de chercher sur la carte"
        className="h-11 w-full rounded-xl border border-border bg-background pl-9 pr-24 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60"
      />
      <Button
        type="submit"
        size="sm"
        disabled={running || text.trim().length < 3}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg"
      >
        {running ? <Loader2 className="animate-spin" /> : "Chercher"}
      </Button>
    </form>
  );
}

function Overview(props: Props) {
  const {
    counts,
    visible,
    onToggle,
    section,
    target,
    onSectionChange,
    onSuggest,
    suggesting,
    canSuggest,
    aiLog,
    zones,
    results,
    onSelect,
    onClear,
    geocoding,
    unplaced,
    hasOwn,
  } = props;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Points affichés">
        {KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => onToggle(kind)}
            aria-pressed={visible[kind]}
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] transition-colors",
              visible[kind]
                ? "border-border bg-background text-foreground hover:bg-surface/70"
                : "border-transparent bg-surface/60 text-muted-foreground line-through hover:bg-surface",
            )}
          >
            <Dot kind={kind} />
            {KIND_LABELS[kind]}
            <span className="tabular-nums text-muted-foreground">{counts[kind]}</span>
          </button>
        ))}
      </div>

      {(geocoding || unplaced > 0 || !hasOwn) && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {geocoding
            ? "Je place tes prospects et entreprises sur la carte…"
            : !hasOwn
              ? "Ajoute des prospects ou des entreprises avec une ville : ils apparaîtront ici."
              : `${unplaced} fiche${unplaced > 1 ? "s" : ""} sans ville reconnue, donc pas sur la carte.`}
        </p>
      )}

      <section className="flex flex-col gap-3">
        <SectionTitle>Suggestions pour ton secteur</SectionTitle>
        <select
          value={section ?? ""}
          onChange={(e) => onSectionChange((e.target.value || null) as NafSection | null)}
          aria-label="Secteur ciblé"
          className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary/60"
        >
          <option value="">Tous les secteurs</option>
          {NAF_SECTION_KEYS.map((key) => (
            <option key={key} value={key}>
              {NAF_SECTIONS[key]}
            </option>
          ))}
        </select>
        {target && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            D'après ta cible : {target.length > 90 ? `${target.slice(0, 90)}…` : target}
          </p>
        )}
        <Button
          variant="outline"
          onClick={onSuggest}
          disabled={suggesting}
          className="h-10 rounded-xl"
        >
          {suggesting ? <Loader2 className="animate-spin" /> : <Dot kind="suggestion" />}
          {canSuggest ? "Suggérer dans cette zone" : "Zoomer puis suggérer"}
        </Button>
      </section>

      {aiLog.length > 0 && (
        <section className="flex flex-col gap-3" aria-live="polite">
          <SectionTitle>Recherche IA en direct</SectionTitle>
          <ol className="flex flex-col gap-2">
            {aiLog.map((line) => (
              <li
                key={line.id}
                className={cn(
                  "flex items-start gap-2 text-[13px] leading-relaxed",
                  line.tone === "muted" && "text-muted-foreground",
                  line.tone === "error" && "text-destructive",
                )}
              >
                <span className="mt-1.5 grid size-2 shrink-0 place-items-center">
                  {line.tone === "working" ? (
                    <span
                      className="size-2 animate-pulse rounded-full motion-reduce:animate-none"
                      style={{ backgroundColor: KIND_COLORS.ai }}
                    />
                  ) : line.tone === "done" ? (
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: KIND_COLORS.ai }}
                    />
                  ) : (
                    <span className="size-1.5 rounded-full bg-muted-foreground/50" />
                  )}
                </span>
                <span className="min-w-0 break-words">{line.text}</span>
              </li>
            ))}
          </ol>
          {zones.length > 0 && (
            <p className="text-[12px] text-muted-foreground">
              Les cercles verts montrent où l'IA cherche.
            </p>
          )}
        </section>
      )}

      {results.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <SectionTitle>Autour du centre de la carte</SectionTitle>
            <button
              type="button"
              onClick={onClear}
              className="rounded-md px-2 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-surface/70 hover:text-foreground"
            >
              Effacer
            </button>
          </div>
          <ul className="-mx-2 flex flex-col">
            {results.map(({ point, km }) => (
              <li key={point.id}>
                <button
                  type="button"
                  onClick={() => onSelect(point.id)}
                  className="flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-surface/70"
                >
                  <Dot kind={point.kind} className="mt-1.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{point.name}</span>
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {point.subtitle}
                    </span>
                  </span>
                  <span className="shrink-0 pt-0.5 text-[12px] tabular-nums text-muted-foreground">
                    {formatKm(km)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-[12px] text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{children}</dd>
    </div>
  );
}

const STAGE_LABELS: Record<string, string> = {
  new: "Nouveau",
  contacted: "Contacté",
  replied: "A répondu",
  meeting: "Rendez-vous",
  won: "Gagné",
  lost: "Perdu",
};

function assistantPrompt(point: MapPoint): string {
  const place = point.place;
  if (place) {
    return `Analyse l'entreprise ${place.name} (SIREN ${place.siren}, ${place.industry}, ${place.city}). Est-ce un bon prospect pour moi, qui contacter et avec quel message ?`;
  }
  if (point.lead) {
    const l = point.lead;
    return `Prépare mon approche pour ${l.name}${l.title ? `, ${l.title}` : ""}${l.company ? ` chez ${l.company}` : ""} (${l.location}). Quel angle et quel premier message ?`;
  }
  const c = point.company;
  return `Analyse l'entreprise ${c?.name ?? point.name} (${c?.industry ?? ""}, ${point.location ?? ""}). Qui contacter et avec quel message ?`;
}

function Detail({ point, ...props }: Props & { point: MapPoint }) {
  const { linkedLeads, nearestOwn, onBack, onAdd, onSimilar, onSelect, suggesting } = props;
  const place = point.place;
  const lead = point.lead;
  const company = point.company;
  const address = place ? [place.address].filter(Boolean).join("") : (point.location ?? "");

  return (
    <div className="flex flex-col gap-6">
      <button
        type="button"
        onClick={onBack}
        className="-ml-2 inline-flex h-8 w-fit items-center gap-1 rounded-lg px-2 text-[13px] text-muted-foreground transition-colors hover:bg-surface/70 hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Retour
      </button>

      <header className="flex flex-col gap-2">
        <span className="inline-flex items-center gap-2 text-[12px] text-muted-foreground">
          <Dot kind={point.kind} />
          {KIND_SINGULAR[point.kind]}
        </span>
        <h2 className="break-words text-xl font-semibold leading-tight">{point.name}</h2>
        {point.subtitle && <p className="text-sm text-muted-foreground">{point.subtitle}</p>}
      </header>

      {place && nearestOwn && (
        <p className="text-[13px] leading-relaxed">
          À {formatKm(nearestOwn.km)} de{" "}
          <button
            type="button"
            onClick={() => onSelect(nearestOwn.point.id)}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {nearestOwn.point.name}
          </button>
          , déjà dans ta base.
        </p>
      )}

      <dl className="flex flex-col gap-4">
        {address && <Row label="Adresse">{address}</Row>}
        {place && (
          <>
            <Row label="Activité">{place.industry}</Row>
            <Row label="Effectif">
              {place.size}
              {place.category ? ` · ${place.category}` : ""}
            </Row>
            <Row label="SIREN">
              <span className="tabular-nums">{place.siren}</span>
            </Row>
            {place.createdAt && (
              <Row label="Créée le">{new Date(place.createdAt).toLocaleDateString("fr-FR")}</Row>
            )}
          </>
        )}
        {lead && (
          <>
            {lead.company && <Row label="Entreprise">{lead.company}</Row>}
            {lead.email && <Row label="E-mail">{lead.email}</Row>}
            {lead.phone && <Row label="Téléphone">{lead.phone}</Row>}
            {lead.stage && <Row label="Étape">{STAGE_LABELS[lead.stage] ?? lead.stage}</Row>}
            {lead.signal && <Row label="Signal">{lead.signal}</Row>}
          </>
        )}
        {company && (
          <>
            {company.industry && company.industry !== "—" && (
              <Row label="Secteur">{company.industry}</Row>
            )}
            {company.size && company.size !== "—" && <Row label="Taille">{company.size}</Row>}
            {company.domain && <Row label="Site">{company.domain}</Row>}
          </>
        )}
      </dl>

      <div className="flex flex-col gap-2">
        {place ? (
          <Button onClick={() => onAdd(place)} className="h-10 rounded-xl">
            <Plus />
            Ajouter à mes entreprises
          </Button>
        ) : lead ? (
          <Button asChild className="h-10 rounded-xl">
            <Link to="/app/people/$id" params={{ id: lead.id }}>
              Ouvrir la fiche
            </Link>
          </Button>
        ) : company ? (
          <Button asChild className="h-10 rounded-xl">
            <Link to="/app/companies/$id" params={{ id: company.id }}>
              Ouvrir la fiche
            </Link>
          </Button>
        ) : null}
        <Button
          variant="outline"
          onClick={() => onSimilar(point)}
          disabled={suggesting}
          className="h-10 rounded-xl"
        >
          {suggesting ? <Loader2 className="animate-spin" /> : <Dot kind="suggestion" />}
          Entreprises du même secteur autour
        </Button>
        {FEATURES.assistant && (
          <Button
            variant="outline"
            onClick={() => openAssistant({ prompt: assistantPrompt(point) })}
            className="h-10 rounded-xl"
          >
            <Sparkles />
            Analyser avec l'assistant
          </Button>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1 text-[13px]">
          <a
            href={googleMapsUrl(
              place?.name ?? company?.name ?? lead?.company ?? point.name,
              address,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
          >
            Voir sur Google Maps
            <ExternalLink className="size-3.5" />
          </a>
          {place && (
            <a
              href={place.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
            >
              Fiche officielle
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
      </div>

      {linkedLeads.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionTitle>Prospects dans cette entreprise</SectionTitle>
          <ul className="-mx-2 flex flex-col">
            {linkedLeads.slice(0, 12).map((l) => (
              <li key={l.id}>
                <Link
                  to="/app/people/$id"
                  params={{ id: l.id }}
                  className="flex flex-col rounded-lg px-2 py-2 transition-colors hover:bg-surface/70"
                >
                  <span className="truncate text-sm font-medium">{l.name}</span>
                  {l.title && (
                    <span className="truncate text-[12px] text-muted-foreground">{l.title}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {place && (
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          Source : registre SIRENE (INSEE), données publiques. Rien n'est enregistré tant que tu
          n'ajoutes pas l'entreprise.
        </p>
      )}
    </div>
  );
}

export function MapPanel(props: Props) {
  const { isMobile, open, onOpenChange, width, onRunAi, aiRunning, selected } = props;

  const body = selected ? <Detail {...props} point={selected} /> : <Overview {...props} />;

  if (isMobile) {
    return (
      <div
        className={cn(
          "absolute inset-x-2 bottom-2 z-10 flex flex-col overflow-hidden rounded-3xl border border-border/70 bg-background/95 shadow-lg backdrop-blur",
          open ? "max-h-[62%]" : "max-h-[96px]",
        )}
      >
        <button
          type="button"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-label={open ? "Réduire le panneau" : "Agrandir le panneau"}
          className="flex h-6 shrink-0 items-center justify-center text-muted-foreground"
        >
          {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
        </button>
        <div className="shrink-0 px-4 pb-3">
          <AiBox onRun={onRunAi} running={aiRunning} />
        </div>
        {open && (
          <div
            key={selected?.id ?? "vue"}
            className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-6 pt-2"
          >
            {body}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside
      style={{ width }}
      className="absolute bottom-3 left-3 top-3 z-10 flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-background/95 shadow-lg backdrop-blur"
    >
      <div className="flex shrink-0 flex-col gap-4 px-6 pb-4 pt-6">
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-xl font-semibold">Carte Lead</h1>
          {selected && (
            <button
              type="button"
              onClick={props.onBack}
              aria-label="Fermer la fiche"
              className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface/70 hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <AiBox onRun={onRunAi} running={aiRunning} />
      </div>
      <div
        key={selected?.id ?? "vue"}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border/60 px-6 pb-8 pt-6"
      >
        {body}
      </div>
    </aside>
  );
}
