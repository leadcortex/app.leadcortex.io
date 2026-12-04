// frontend/components/agent/agent-page.tsx
// Agent IA plein écran : la demande à gauche, les entreprises trouvées à droite,
// remplies au fil de la recherche. On garde celles qui intéressent.

import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowLeft, ExternalLink, Loader2, Send, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { activity, mergeResults, placeToLead } from "@/lib/agent/results";
import { guessDomainFromName } from "@/lib/companies/database";
import { cn } from "@/lib/core/utils";
import { useAppStore } from "@/lib/state/store";
import { findNearbyCompanies, planMapSearch } from "@server/map/map.functions";
import type { MapPlace, MapSearchPlan } from "@shared/domain/map";

type Line = { id: number; from: "me" | "agent"; text: string };

const EXAMPLES = [
  "Agences web à Lyon et Grenoble",
  "Cabinets de conseil à Nantes",
  "Industrie autour de Clermont-Ferrand",
];

/** Pages demandées par zone à chaque tour (25 entreprises par page). */
const PAGES_PER_TURN = 2;

const message = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "La recherche a échoué.";

export function AgentPage() {
  const navigate = useNavigate();
  const { companies, addCompany, importLeads } = useAppStore();
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [results, setResults] = useState<MapPlace[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"chat" | "table">("chat");
  const [next, setNext] = useState<{ plan: MapSearchPlan; page: number } | null>(null);
  const dismissed = useRef(new Set<string>());
  const found = useRef<MapPlace[]>([]);
  const lineId = useRef(0);

  const say = (from: Line["from"], value: string) =>
    setLines((current) => [...current, { id: ++lineId.current, from, text: value }]);

  const publish = (list: MapPlace[]) => {
    found.current = list;
    setResults(list);
  };

  async function search(plan: MapSearchPlan, fromPage: number) {
    let more = false;
    for (const zone of plan.zones) {
      say("agent", `Je cherche autour de ${zone.label} (${zone.radiusKm} km)…`);
      const before = found.current.length;
      for (let page = fromPage; page < fromPage + PAGES_PER_TURN; page++) {
        const batch = await findNearbyCompanies({
          data: {
            lat: zone.lat,
            lon: zone.lon,
            radiusKm: zone.radiusKm,
            section: plan.naf ? null : plan.section,
            naf: plan.naf,
            page,
          },
        });
        publish(mergeResults(found.current, batch, dismissed.current));
        if (batch.length === 0) break;
        if (page === fromPage + PAGES_PER_TURN - 1) more = true;
      }
      const added = found.current.length - before;
      say(
        "agent",
        `${added} nouvelle${added > 1 ? "s" : ""} entreprise${added > 1 ? "s" : ""} à ${zone.label}.`,
      );
    }
    setNext(more ? { plan, page: fromPage + PAGES_PER_TURN } : null);
  }

  async function run(work: () => Promise<void>) {
    setRunning(true);
    try {
      await work();
    } catch (error) {
      say("agent", message(error));
    } finally {
      setRunning(false);
    }
  }

  const ask = (value: string) => {
    const instruction = value.trim();
    if (instruction.length < 3 || running) return;
    setText("");
    say("me", instruction);
    void run(async () => {
      const plan = await planMapSearch({ data: { instruction, center: null } });
      if (plan.zones.length === 0) {
        say("agent", "Je ne trouve aucun lieu dans la demande. Citez au moins une ville.");
        return;
      }
      say("agent", plan.summary);
      if (!plan.usedAi) {
        say(
          "agent",
          "Sans clé IA, je lis la demande par mots-clés. Une clé dans Paramètres affine la lecture.",
        );
      }
      await search(plan, 1);
    });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(text);
  };

  const toggle = (siren: string) =>
    setPicked((current) => {
      const copy = new Set(current);
      if (!copy.delete(siren)) copy.add(siren);
      return copy;
    });

  const dismiss = (sirens: string[]) => {
    for (const s of sirens) dismissed.current.add(s);
    publish(found.current.filter((p) => !dismissed.current.has(p.siren)));
    setPicked((current) => new Set([...current].filter((s) => !dismissed.current.has(s))));
  };

  const selection = results.filter((p) => picked.has(p.siren));
  const withDirector = selection.filter((p) => p.director).length;
  const allPicked = results.length > 0 && selection.length === results.length;

  const keepOnlyPicked = () =>
    dismiss(results.filter((p) => !picked.has(p.siren)).map((p) => p.siren));

  const saveCompanies = () => {
    const known = new Set(companies.map((c) => c.name.trim().toLowerCase()));
    let added = 0;
    for (const place of selection) {
      if (known.has(place.name.trim().toLowerCase())) continue;
      known.add(place.name.trim().toLowerCase());
      addCompany({
        name: place.name,
        domain: guessDomainFromName(place.name) ?? "",
        industry: activity(place),
        location: place.city || place.address || "—",
        size: place.size,
        revenue: "—",
        employees: 0,
        intent: "warm",
        saved: true,
        description: `SIREN ${place.siren}${place.address ? ` · ${place.address}` : ""}`,
      });
      added++;
    }
    toast.success(`${added} entreprise${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}`);
  };

  const saveProspects = async () => {
    const inputs = selection.flatMap((p) => placeToLead(p) ?? []);
    if (inputs.length === 0) return;
    setSaving(true);
    try {
      const { created, duplicates } = await importLeads(inputs);
      toast.success(
        `${created} prospect${created > 1 ? "s" : ""} créé${created > 1 ? "s" : ""}` +
          (duplicates ? `, ${duplicates} déjà présent${duplicates > 1 ? "s" : ""}` : ""),
        { action: { label: "Voir", onClick: () => void navigate({ to: "/app/people" }) } },
      );
    } catch (error) {
      toast.error(message(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        <Button asChild variant="ghost" size="sm">
          <Link to="/app">
            <ArrowLeft />
            Retour
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">Agent IA</h1>
        <div className="flex gap-1 md:hidden" role="tablist" aria-label="Affichage">
          {(["chat", "table"] as const).map((v) => (
            <Button
              key={v}
              role="tab"
              aria-selected={view === v}
              size="sm"
              variant={view === v ? "secondary" : "ghost"}
              onClick={() => setView(v)}
            >
              {v === "chat" ? "Discussion" : `Résultats ${results.length || ""}`}
            </Button>
          ))}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <section
          aria-label="Discussion avec l'agent"
          className={cn(
            "flex min-h-0 w-full flex-col md:w-[380px] md:shrink-0 md:border-r md:border-border",
            view !== "chat" && "hidden md:flex",
          )}
        >
          <div
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
            aria-live="polite"
          >
            {lines.length === 0 && (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">
                  Dites qui vous cherchez et où. La liste se remplit à côté.
                </p>
                {EXAMPLES.map((example) => (
                  <Button
                    key={example}
                    variant="outline"
                    className="justify-start"
                    onClick={() => ask(example)}
                  >
                    {example}
                  </Button>
                ))}
              </div>
            )}
            {lines.map((line) => (
              <p
                key={line.id}
                data-selectable
                className={cn(
                  "max-w-[90%] break-words rounded-2xl px-3 py-2 text-sm leading-relaxed",
                  line.from === "me"
                    ? "self-end bg-primary text-primary-foreground"
                    : "self-start bg-surface",
                )}
              >
                {line.text}
              </p>
            ))}
            {running && <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />}
          </div>
          <form onSubmit={submit} className="flex shrink-0 gap-2 border-t border-border p-3">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              aria-label="Votre demande"
              placeholder="Ex. : agences web à Lyon"
              className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-base outline-none focus:border-primary md:text-sm"
            />
            <Button
              type="submit"
              disabled={running || text.trim().length < 3}
              aria-label="Envoyer"
              className="size-11 shrink-0"
            >
              <Send />
            </Button>
          </form>
        </section>

        <section
          aria-label="Entreprises trouvées"
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col",
            view !== "table" && "hidden md:flex",
          )}
        >
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2">
            <p className="mr-auto text-sm text-muted-foreground">
              {results.length} entreprise{results.length > 1 ? "s" : ""} · {selection.length} gardée
              {selection.length > 1 ? "s" : ""}
            </p>
            <Button variant="ghost" size="sm" disabled={!selection.length} onClick={keepOnlyPicked}>
              N'afficher que celles-ci
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!selection.length}
              onClick={saveCompanies}
            >
              Ajouter aux entreprises
            </Button>
            <Button
              size="sm"
              disabled={!withDirector || saving}
              onClick={() => void saveProspects()}
            >
              {saving && <Loader2 className="animate-spin" />}
              Créer {withDirector || ""} prospect{withDirector > 1 ? "s" : ""}
            </Button>
          </div>

          <div className="min-h-0 flex-1 overflow-auto">
            {results.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Aucune entreprise pour l'instant.
              </p>
            ) : (
              <table className="w-full min-w-[720px] border-separate border-spacing-0 text-sm">
                <thead className="sticky top-0 z-10 bg-surface text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="w-10 border-b border-border px-3 py-2">
                      <Checkbox
                        aria-label="Tout garder"
                        checked={allPicked}
                        onCheckedChange={() =>
                          setPicked(allPicked ? new Set() : new Set(results.map((p) => p.siren)))
                        }
                      />
                    </th>
                    {["Entreprise", "Dirigeant", "Activité", "Ville", "Effectif", ""].map(
                      (h, i) => (
                        <th key={i} className="border-b border-border px-3 py-2 font-medium">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {results.map((p) => (
                    <tr key={p.siren} className={cn(picked.has(p.siren) && "bg-primary/10")}>
                      <td className="border-b border-border px-3 py-2">
                        <Checkbox
                          aria-label={`Garder ${p.name}`}
                          checked={picked.has(p.siren)}
                          onCheckedChange={() => toggle(p.siren)}
                        />
                      </td>
                      <td className="max-w-[260px] border-b border-border px-3 py-2">
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1 font-medium hover:text-primary"
                        >
                          <span className="truncate">{p.name}</span>
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      </td>
                      <td className="border-b border-border px-3 py-2">
                        {p.director ? (
                          <>
                            <span className="block">{p.director.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              {p.director.role}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Non publié</span>
                        )}
                      </td>
                      <td className="max-w-[220px] truncate border-b border-border px-3 py-2">
                        {activity(p)}
                      </td>
                      <td className="border-b border-border px-3 py-2">{p.city}</td>
                      <td className="border-b border-border px-3 py-2">{p.size}</td>
                      <td className="border-b border-border px-2 py-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Écarter ${p.name}`}
                          onClick={() => dismiss([p.siren])}
                        >
                          <X />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {next && (
              <div className="flex justify-center p-4">
                <Button
                  variant="outline"
                  disabled={running}
                  onClick={() => void run(() => search(next.plan, next.page))}
                >
                  {running && <Loader2 className="animate-spin" />}
                  Chercher la suite
                </Button>
              </div>
            )}
          </div>
          <p className="shrink-0 border-t border-border px-4 py-2 text-xs text-muted-foreground">
            Source : registre public des entreprises. Il ne donne ni e-mail ni téléphone.
            Prospection B2B : informez la personne et respectez son opposition.
          </p>
        </section>
      </div>
    </div>
  );
}
