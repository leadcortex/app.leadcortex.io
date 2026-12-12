// frontend/routes/app/enrichment/index.tsx
// Enrichissement réel : couverture des fiches, et compléments tirés du registre
// public des entreprises après confirmation. L'ancienne version (sources et
// crédits simulés) reste dans mis-de-cote/.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "@/components/icons";
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/state/store";
import {
  listWhyNowCompanies,
  searchCompanySiren,
  setCompanySiren,
} from "@server/why-now/why-now.functions";
import type { SirenCandidate, WhyNowCompany } from "@shared/domain/why-now";

export const Route = createFileRoute("/app/enrichment/")({
  head: () => ({ meta: [{ title: "Enrichissement · Sonavit" }] }),
  component: EnrichmentPage,
});

const FIELDS = [
  { key: "email", label: "E-mail" },
  { key: "phone", label: "Téléphone" },
  { key: "title", label: "Poste" },
  { key: "location", label: "Ville" },
  { key: "linkedin", label: "LinkedIn" },
] as const;

const message = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "Une erreur est survenue.";

const empty = (value: string | undefined) => !value || value === "—";

function EnrichmentPage() {
  const { leads, updateLead } = useAppStore();
  const [companies, setCompanies] = useState<WhyNowCompany[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Record<string, SirenCandidate[]>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setCompanies(await listWhyNowCompanies());
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const work = async (name: string, task: () => Promise<void>) => {
    setBusy(name);
    try {
      await task();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(null);
    }
  };

  const search = (name: string) =>
    work(name, async () => {
      const found = await searchCompanySiren({ data: { companyName: name } });
      setCandidates((c) => ({ ...c, [name]: found }));
    });

  const confirm = (company: WhyNowCompany, candidate: SirenCandidate) =>
    work(company.name, async () => {
      const result = await setCompanySiren({
        data: { companyName: company.name, siren: candidate.siren },
      });
      // Seuls les champs vides sont complétés : rien de saisi n'est écrasé.
      const targets = leads.filter((l) => company.prospectIds.includes(l.id) && empty(l.location));
      if (candidate.city) {
        for (const lead of targets) await updateLead(lead.id, { location: candidate.city });
      }
      const filled = candidate.city ? targets.length : 0;
      toast.success(
        `${company.name} reliée au SIREN ${candidate.siren}` +
          (filled ? ` · ville ajoutée à ${filled} prospect${filled > 1 ? "s" : ""}` : ""),
        result.enriched
          ? {
              description: `${[result.size, result.sector].filter(Boolean).join(" · ")} — enregistré sur ${result.enriched} fiche${result.enriched > 1 ? "s" : ""} pour les séquences IA.`,
            }
          : undefined,
      );
      await load();
    });

  const todo = companies?.filter((c) => c.status === "unmatched") ?? [];
  const done = companies?.filter((c) => c.status === "confirmed") ?? [];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 md:p-8">
      <PageHeader eyebrow="Prospecter" title="Enrichissement" />

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Ce qui remplit vos {leads.length} fiches</h2>
        {FIELDS.map(({ key, label }) => {
          const count = leads.filter((l) => !empty(l[key])).length;
          const pct = leads.length ? Math.round((count / leads.length) * 100) : 0;
          return (
            <div key={key} className="flex items-center gap-3 text-sm">
              <span className="w-24 shrink-0">{label}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                <span className="block h-full bg-primary" style={{ width: `${pct}%` }} />
              </span>
              <span className="w-20 shrink-0 text-right tabular-nums text-muted-foreground">
                {count} · {pct} %
              </span>
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">
          Le registre public complète l'identité de l'entreprise, la ville, la taille et le secteur
          (utilisés par les séquences IA). Les e-mails et les téléphones demandent un fournisseur
          payant, pas encore branché.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">
          Entreprises à relier au registre {companies && `(${todo.length})`}
        </h2>
        {error ? (
          <p className="text-sm text-destructive">
            {error}{" "}
            <button type="button" className="underline" onClick={() => void load()}>
              Réessayer
            </button>
          </p>
        ) : !companies ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : todo.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Rien à relier.{" "}
            <Link to="/app/people" className="text-primary underline-offset-4 hover:underline">
              Voir les prospects
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {todo.map((company) => (
              <li key={company.name} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {company.name}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => void search(company.name)}
                  >
                    {busy === company.name && <Loader2 className="animate-spin" />}
                    Chercher au registre
                  </Button>
                </div>
                {candidates[company.name]?.length === 0 && (
                  <p className="text-sm text-muted-foreground">Aucune entreprise trouvée.</p>
                )}
                {candidates[company.name]?.map((c) => (
                  <div key={c.siren} className="flex items-center gap-3 rounded-lg bg-surface p-2">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate">{c.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[c.city, c.postalCode, `SIREN ${c.siren}`, c.active ? null : "cessée"]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {(c.size || c.sector) && (
                        <span className="block text-xs text-muted-foreground">
                          {[c.size, c.sector].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void confirm(company, c)}
                    >
                      C'est elle
                    </Button>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {done.length} entreprise{done.length > 1 ? "s" : ""} déjà reliée
            {done.length > 1 ? "s" : ""}.{" "}
            <Link
              to="/app/people/signals"
              className="text-primary underline-offset-4 hover:underline"
            >
              Voir leurs signaux
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
