// frontend/components/agent/agent-workspace.tsx
// L'espace de travail : une liste d'aperçus (un par résultat de l'agent) ; un clic ouvre
// l'aperçu en grand. Prospects et entreprises affichent la vraie page de l'app.

import { useEffect, useRef, useState, type ComponentType } from "react";
import { Link } from "@tanstack/react-router";

import {
  Building2,
  ArrowLeft,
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
import type { SectionId } from "./agent-previews";
import type { Agent } from "./use-agent";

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
      <div className="min-h-0 flex-1 overflow-y-auto">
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
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {focus ? (
        <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-xl border border-border">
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
    </div>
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

type Meta = {
  icon: ComponentType<{ className?: string }>;
  title: string;
  summary: string;
  lines: string[];
};

/** Titre, résumé et quelques lignes d'aperçu d'une section, d'après l'état réel de l'agent. */
function metaOf(id: SectionId, agent: Agent): Meta {
  const unmatched = agent.registry?.filter((c) => c.status === "unmatched").length;
  switch (id) {
    case "prospects":
      return {
        icon: Users,
        title: `Vos prospects · ${agent.leads.length}`,
        summary:
          agent.leadsView?.title ??
          (agent.created.size ? `${agent.created.size} créés ici` : "Fiches de l'application"),
        lines: agent.leads.slice(0, 3).map((l) => [l.name, l.company].filter(Boolean).join(" · ")),
      };
    case "file":
      return {
        icon: FileText,
        title: agent.table ? `Fichier ${agent.table.name}` : "Fichier",
        summary: agent.table ? plural(agent.table.total, "ligne") : "",
        lines: (agent.table?.rows ?? [])
          .slice(0, 3)
          .map((r) => r.filter(Boolean).slice(0, 3).join(" · ")),
      };
    case "companies":
      return {
        icon: Building2,
        title: `Entreprises · ${agent.places.length}`,
        summary: `${agent.saved.size} ajoutées, ${agent.picked.size} cochées`,
        lines: agent.places.slice(0, 3).map((p) => [p.name, p.city].filter(Boolean).join(" · ")),
      };
    case "map": {
      const city = agent.zones.at(-1)?.label.split(",")[0];
      return {
        icon: MapPin,
        title: city ? `Carte · ${city}` : "Carte",
        summary: plural(agent.places.length, "entreprise"),
        lines: agent.zones.slice(0, 3).map((z) => `${z.label.split(",")[0]} · ${z.radiusKm} km`),
      };
    }
    case "enrich":
      return {
        icon: Sparkles,
        title: "Enrichissement",
        summary: unmatched === undefined ? "" : `${unmatched} à relier`,
        lines: [],
      };
    case "mail":
      return {
        icon: Mail,
        title: "Emails",
        summary: agent.draft ? "Brouillon en cours" : (agent.account?.address ?? ""),
        lines: agent.threads?.slice(0, 3).map((t) => t.subject ?? "") ?? [],
      };
  }
}

const hour = (at: number) =>
  new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** La vraie page de l'app, sans barre latérale ni en-tête (?embed=1), rechargée à chaque résultat. */
function RealPage({ id, rev }: { id: SectionId; rev: number }) {
  return (
    <iframe
      key={rev}
      title={`Page ${id}`}
      src={`${PAGES[id]}?embed=1`}
      className="min-h-0 w-full flex-1 border-0 bg-background"
    />
  );
}

function Detail({ agent, id, back }: { agent: Agent; id: SectionId; back: boolean }) {
  const { icon: Icon, title } = metaOf(id, agent);
  const real = id === "prospects" || id === "companies";
  const [page, setPage] = useState<Partial<Record<SectionId, boolean>>>({});
  const showPage = real && (page[id] ?? (id === "prospects" || agent.saved.size > 0));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-12 shrink-0 items-center gap-2 border-b border-border px-4 py-2">
        {back && (
          <Button
            variant="ghost"
            size="sm"
            aria-label="Retour aux aperçus"
            onClick={agent.closePreview}
          >
            <ArrowLeft />
            <span className="hidden sm:inline">Aperçus</span>
          </Button>
        )}
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
        {agent.active === id && <Loader2 className="size-4 shrink-0 animate-spin text-primary" />}
        {real && (
          <Button variant="ghost" size="sm" onClick={() => setPage({ ...page, [id]: !showPage })}>
            {showPage ? "Résultats de l'agent" : "Page réelle"}
          </Button>
        )}
        <Button asChild variant="outline" size="sm">
          <Link to={PAGES[id]}>
            <ExternalLink />
            <span className="hidden sm:inline">Ouvrir la page</span>
          </Link>
        </Button>
      </div>
      {showPage ? (
        <RealPage id={id} rev={agent.rev} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {id === "prospects" && <Prospects agent={agent} />}
          {id === "file" && <FileTable agent={agent} />}
          {id === "companies" && <Companies agent={agent} />}
          {id === "map" && <LeadMap agent={agent} />}
          {id === "enrich" && <EnrichPanel agent={agent} />}
          {id === "mail" && <MailPanel agent={agent} />}
        </div>
      )}
    </div>
  );
}

export function AgentWorkspace({ agent }: { agent: Agent }) {
  const { previews, focused } = agent;
  const canGoBack = previews.length > 1;
  useEffect(() => {
    if (!focused || !canGoBack) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && agent.closePreview();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, canGoBack, agent]);

  if (previews.length === 0) {
    return (
      <p className="m-auto flex items-center gap-2 px-4 text-center text-sm text-muted-foreground">
        {agent.running && <Loader2 className="size-4 animate-spin" />}
        L'aperçu s'affiche quand l'agent agit.
      </p>
    );
  }
  if (focused) return <Detail agent={agent} id={focused} back={canGoBack} />;
  return (
    <ul className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      {previews.map(({ section, at }) => {
        const { icon: Icon, title, summary, lines } = metaOf(section, agent);
        return (
          <li key={section}>
            <button
              type="button"
              onClick={() => agent.openPreview(section)}
              className="flex w-full flex-col gap-2 rounded-2xl border border-border bg-background p-4 text-left transition-colors hover:bg-secondary/60"
            >
              <span className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {hour(at)}
                </span>
              </span>
              {summary && <span className="truncate text-xs text-muted-foreground">{summary}</span>}
              {lines.filter(Boolean).length > 0 && (
                <span className="flex flex-col gap-1 rounded-xl bg-secondary/50 px-3 py-2 text-xs">
                  {lines.filter(Boolean).map((l, i) => (
                    <span key={i} className="truncate">
                      {l}
                    </span>
                  ))}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
