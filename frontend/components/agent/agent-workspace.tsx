// frontend/components/agent/agent-workspace.tsx
// L'espace de travail : une version compacte de chaque section, repliée au départ,
// que l'agent ouvre et remplit en direct.

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";

import {
  Building2,
  ChevronDown,
  Download,
  FileText,
  ExternalLink,
  Loader2,
  Mail,
  MapPin,
  Sparkles,
  Users,
  X,
} from "@/components/icons";
import { MapCanvas, type MapCanvasHandle } from "@/components/map/map-canvas";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollableTable } from "@/components/ui/scrollable-table";
import { activity } from "@/lib/agent/results";
import { cn } from "@/lib/core/utils";
import { EnrichPanel } from "./enrich-panel";
import { MailPanel } from "./mail-panel";
import type { Agent, SectionId } from "./use-agent";

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

const PAGES = {
  prospects: "/app/people",
  companies: "/app/companies",
  map: "/app/carte",
  enrich: "/app/enrichment",
  mail: "/app/emails",
  file: "/app/people",
} as const;

/** Fiches montrées au plus dans le panneau (le reste est dans la page complète). */
const LEADS_SHOWN = 100;

function Section({
  agent,
  id,
  icon: Icon,
  title,
  status,
  children,
}: {
  agent: Agent;
  id: SectionId;
  icon: ComponentType<{ className?: string }>;
  title: string;
  status: string;
  children: ReactNode;
}) {
  const open = agent.open.has(id);
  const working = agent.active === id;
  if (!agent.used.has(id)) return null;
  return (
    <section className="border-b border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => agent.show(id, !open)}
        className={cn(
          "flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-secondary",
          working && "bg-primary/10",
        )}
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="shrink-0 text-sm font-semibold">{title}</span>
        <span className="min-w-0 flex-1 truncate text-right text-xs tabular-nums text-muted-foreground">
          {status}
        </span>
        {working ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
        ) : (
          <ChevronDown
            className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")}
          />
        )}
      </button>
      {open && (
        <div className="flex flex-col gap-3 px-4 pb-4 pt-2">
          {children}
          <Link
            to={PAGES[id]}
            className="self-start text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Ouvrir la page complète
          </Link>
        </div>
      )}
    </section>
  );
}

/** Les fiches que l'agent vient de créer, de ranger ou d'ouvrir. */
function LeadsView({ agent }: { agent: Agent }) {
  const view = agent.leadsView;
  if (!view) return null;
  const ids = new Set(view.ids);
  const rows = agent.leads.filter((l) => ids.has(l.id));
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-medium">
        {view.title} <span className="text-muted-foreground">· {plural(rows.length, "fiche")}</span>
      </p>
      <ScrollableTable
        headers={["Nom", "Poste", "Entreprise", "E-mail"]}
        rows={rows.slice(0, LEADS_SHOWN).map((l) => [l.name, l.title, l.company, l.email ?? ""])}
      />
      {rows.length > LEADS_SHOWN && (
        <p className="text-xs text-muted-foreground">
          {rows.length - LEADS_SHOWN} autres dans la page complète.
        </p>
      )}
    </div>
  );
}

/** Le CSV exporté : en-têtes et lignes, avec le bouton de téléchargement. */
function FileTable({ agent }: { agent: Agent }) {
  const table = agent.table;
  if (!table) return null;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm">
          {table.name}{" "}
          <span className="text-muted-foreground">
            · {plural(table.total, "ligne")}
            {table.total > table.rows.length ? ` (${table.rows.length} affichées)` : ""}
          </span>
        </p>
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <a href={table.url} download={table.name}>
            <Download className="size-4" />
            Télécharger
          </a>
        </Button>
      </div>
      <div className="max-h-80 overflow-y-auto">
        <ScrollableTable headers={table.headers} rows={table.rows} />
      </div>
    </>
  );
}

function Prospects({ agent }: { agent: Agent }) {
  const pool = agent.places.some((p) => agent.picked.has(p.siren))
    ? agent.places.filter((p) => agent.picked.has(p.siren))
    : agent.places;
  const people = pool.filter((p) => p.director);
  const pending = people.filter((p) => !agent.created.has(p.siren));
  if (people.length === 0) {
    return agent.leadsView ? (
      <LeadsView agent={agent} />
    ) : (
      <p className="text-sm text-muted-foreground">
        Les dirigeants des entreprises trouvées apparaîtront ici.
      </p>
    );
  }
  return (
    <>
      <LeadsView agent={agent} />
      <Button
        size="sm"
        className="self-start"
        disabled={agent.running || pending.length === 0}
        onClick={() => void agent.createProspects()}
      >
        {pending.length
          ? `Créer ${plural(pending.length, "prospect")}`
          : "Toutes les fiches sont créées"}
      </Button>
      <ul className="max-h-64 divide-y divide-border overflow-y-auto">
        {people.map((p) => (
          <li key={p.siren} className="flex items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{p.director!.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {p.director!.role} · {p.name}
              </span>
            </span>
            {agent.created.has(p.siren) && (
              <span className="text-xs text-primary">Fiche créée</span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Companies({ agent }: { agent: Agent }) {
  const { places, picked } = agent;
  const chosen = places.filter((p) => picked.has(p.siren));
  const all = places.length > 0 && chosen.length === places.length;
  if (places.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucune entreprise pour l'instant.</p>;
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <label className="mr-auto flex items-center gap-2 text-sm">
          <Checkbox
            checked={all}
            onCheckedChange={() =>
              agent.setPicked(all ? new Set() : new Set(places.map((p) => p.siren)))
            }
          />
          Tout cocher
        </label>
        <Button
          variant="ghost"
          size="sm"
          disabled={!chosen.length}
          onClick={() =>
            agent.dismiss(places.filter((p) => !picked.has(p.siren)).map((p) => p.siren))
          }
        >
          Ne garder que les cochées
        </Button>
        <Button size="sm" disabled={agent.running} onClick={() => void agent.saveCompanies()}>
          Ajouter {plural(chosen.length || places.length, "entreprise")}
        </Button>
      </div>
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {places.map((p) => (
          <li key={p.siren} className="flex items-center gap-3 py-2 text-sm">
            <Checkbox
              aria-label={`Cocher ${p.name}`}
              checked={picked.has(p.siren)}
              onCheckedChange={() => agent.toggle(p.siren)}
            />
            <span className="min-w-0 flex-1">
              <a
                href={p.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1 font-medium hover:text-primary"
              >
                <span className="truncate">{p.name}</span>
                <ExternalLink className="size-3 shrink-0" />
              </a>
              <span className="block truncate text-xs text-muted-foreground">
                {[activity(p), p.city, p.size, p.director?.name].filter(Boolean).join(" · ")}
              </span>
            </span>
            {agent.saved.has(p.siren) && <span className="text-xs text-primary">Ajoutée</span>}
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Écarter ${p.name}`}
              onClick={() => agent.dismiss([p.siren])}
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Source : registre public des entreprises, sans e-mail ni téléphone. Prospection B2B :
        informez la personne et respectez son opposition.
      </p>
    </>
  );
}

function LeadMap({ agent }: { agent: Agent }) {
  const points = agent.places.map((p) => ({
    id: p.siren,
    kind: "ai" as const,
    name: p.name,
    subtitle: activity(p),
    lat: p.lat,
    lon: p.lon,
    place: p,
  }));
  const focus = agent.zones.at(-1);
  return (
    <>
      {focus ? (
        <div className="relative h-64 overflow-hidden rounded-xl border border-border">
          <CompactMap agent={agent} points={points} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">La carte s'affiche à la première recherche.</p>
      )}
      {agent.zones.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs tabular-nums text-muted-foreground">
          {agent.zones.map((z) => (
            <li key={z.id}>
              {z.label} · {z.radiusKm} km ·{" "}
              {z.status === "searching"
                ? "recherche…"
                : z.status === "failed"
                  ? "échec"
                  : plural(z.count, "entreprise")}
            </li>
          ))}
        </ul>
      )}
      {agent.next && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={agent.running}
            onClick={() => void agent.searchMore()}
          >
            Chercher la suite
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={agent.running}
            onClick={() => void agent.widen()}
          >
            Doubler le rayon
          </Button>
        </div>
      )}
    </>
  );
}

function CompactMap({
  agent,
  points,
}: {
  agent: Agent;
  points: React.ComponentProps<typeof MapCanvas>["points"];
}) {
  const map = useRef<MapCanvasHandle>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const zoneKey = agent.zones.map((z) => z.id).join();
  useEffect(() => {
    // Sur les zones : le registre place certaines entreprises à leur siège, loin de là.
    map.current?.fitTo(agent.zones, 11);
    // Recadrage à chaque nouvelle zone, pas à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneKey]);
  const name = points.find((p) => p.id === selected)?.name;
  return (
    <>
      <MapCanvas
        ref={map}
        points={points}
        zones={agent.zones}
        selectedId={selected}
        me={null}
        onSelect={setSelected}
        onViewChange={() => {}}
        padding={{ left: 0, bottom: 0, top: 0 }}
        className="size-full"
      />
      {name && (
        <p className="absolute left-2 top-2 max-w-[80%] truncate rounded-lg border border-border bg-popover px-2 py-1 text-xs">
          {name}
        </p>
      )}
    </>
  );
}

export function AgentWorkspace({ agent }: { agent: Agent }) {
  const unmatched = agent.registry?.filter((c) => c.status === "unmatched").length;
  if (agent.used.size === 0) {
    return (
      <p className="m-auto px-4 text-center text-sm text-muted-foreground">
        L'aperçu s'affiche quand l'agent agit.
      </p>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Section
        agent={agent}
        id="prospects"
        icon={Users}
        title="Prospects"
        status={`${plural(agent.leads.length, "fiche")}${agent.created.size ? ` · ${agent.created.size} d'ici` : ""}`}
      >
        <Prospects agent={agent} />
      </Section>
      <Section
        agent={agent}
        id="file"
        icon={FileText}
        title="Fichier"
        status={agent.table?.name ?? ""}
      >
        <FileTable agent={agent} />
      </Section>
      <Section
        agent={agent}
        id="companies"
        icon={Building2}
        title="Entreprises"
        status={agent.places.length ? `${agent.places.length} trouvées` : ""}
      >
        <Companies agent={agent} />
      </Section>
      <Section
        agent={agent}
        id="map"
        icon={MapPin}
        title="Carte"
        status={agent.zones.map((z) => z.label.split(",")[0]).join(", ")}
      >
        <LeadMap agent={agent} />
      </Section>
      <Section
        agent={agent}
        id="enrich"
        icon={Sparkles}
        title="Enrichissement"
        status={unmatched === undefined ? "" : `${unmatched} à relier`}
      >
        <EnrichPanel agent={agent} />
      </Section>
      <Section
        agent={agent}
        id="mail"
        icon={Mail}
        title="Emails"
        status={agent.draft ? "Brouillon en cours" : (agent.account?.address ?? "")}
      >
        <MailPanel agent={agent} />
      </Section>
    </div>
  );
}
