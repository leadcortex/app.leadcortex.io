// frontend/routes/app/people/signals.tsx
//
// « Pourquoi maintenant » : événements publics récents (SIRENE, BODACC) sur les
// entreprises des prospects. Le SIREN n'est relié qu'après confirmation.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { openAssistant } from "@/components/ai-assistant/assistant-bus";
import { AlertTriangle, ArrowLeft, ExternalLink, Loader2 } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { dateInputToIso, formatFollowUp, isoToDateInput } from "@/lib/people/follow-up";
import { errorMessage } from "@/lib/people/lead-sync";
import { buildHookPrompt, formatSignalDate } from "@/lib/people/why-now";
import { useAppStore } from "@/lib/state/store";
import {
  getCompanySignals,
  listWhyNowCompanies,
  searchCompanySiren,
  setCompanySiren,
} from "@server/why-now/why-now.functions";
import type { CompanySignals, SirenCandidate, WhyNowCompany } from "@shared/domain/why-now";

export const Route = createFileRoute("/app/people/signals")({
  head: () => ({ meta: [{ title: "Pourquoi maintenant · LeadCortex" }] }),
  component: WhyNowPage,
});

// Au-delà, les signaux se chargent à la demande pour ménager les services publics.
const AUTO_LOAD = 15;

const btn =
  "inline-flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium transition-colors hover:bg-surface disabled:opacity-50";

type SignalState =
  | { status: "loading" }
  | { status: "done"; data: CompanySignals | null }
  | { status: "error"; message: string };

function WhyNowPage() {
  const [companies, setCompanies] = useState<WhyNowCompany[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [signals, setSignals] = useState<Record<string, SignalState>>({});

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setCompanies(await listWhyNowCompanies());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadSignals = useCallback(async (name: string) => {
    setSignals((s) => ({ ...s, [name]: { status: "loading" } }));
    try {
      const data = await getCompanySignals({ data: { companyName: name } });
      setSignals((s) => ({ ...s, [name]: { status: "done", data } }));
    } catch (error) {
      const message = errorMessage(error, "Signaux indisponibles pour le moment.");
      setSignals((s) => ({ ...s, [name]: { status: "error", message } }));
    }
  }, []);

  // Chargement un par un, pour ne pas solliciter les services publics en rafale.
  useEffect(() => {
    if (!companies) return;
    const next = companies
      .filter((c) => c.status === "confirmed")
      .slice(0, AUTO_LOAD)
      .find((c) => !signals[c.name]);
    const busy = Object.values(signals).some((s) => s.status === "loading");
    if (next && !busy) void loadSignals(next.name);
  }, [companies, signals, loadSignals]);

  const onMatched = (name: string, siren: string | null) => {
    setCompanies(
      (list) =>
        list?.map((c) =>
          c.name === name ? { ...c, siren, status: siren ? "confirmed" : "none" } : c,
        ) ?? null,
    );
    setSignals((s) => {
      const { [name]: _removed, ...rest } = s;
      return rest;
    });
    if (siren) void loadSignals(name);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-8 md:py-8">
      <Link
        to="/app/people"
        className="inline-flex h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Prospects
      </Link>
      <h1 className="mt-2 font-display text-3xl italic md:text-4xl">Pourquoi maintenant</h1>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">
        Événements publiés ces deux dernières années sur les entreprises de vos prospects, d'après
        le répertoire SIRENE et le BODACC.
      </p>

      <div className="mt-8">
        {failed ? (
          <div className="py-8">
            <p className="text-sm">Impossible de charger vos entreprises.</p>
            <button type="button" onClick={() => void load()} className={cn(btn, "mt-4")}>
              Réessayer
            </button>
          </div>
        ) : !companies ? (
          <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> Chargement
          </p>
        ) : companies.length === 0 ? (
          <div className="py-8">
            <p className="text-sm">Aucun prospect n'a d'entreprise renseignée.</p>
            <Link to="/app/people" className={cn(btn, "mt-4")}>
              Voir les prospects
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {companies.map((company) => (
              <CompanyRow
                key={company.name}
                company={company}
                signal={signals[company.name]}
                onLoadSignals={() => void loadSignals(company.name)}
                onMatched={(siren) => onMatched(company.name, siren)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CompanyRow({
  company,
  signal,
  onLoadSignals,
  onMatched,
}: {
  company: WhyNowCompany;
  signal: SignalState | undefined;
  onLoadSignals: () => void;
  onMatched: (siren: string | null) => void;
}) {
  const { leads } = useAppStore();
  const [searching, setSearching] = useState(false);
  const people = company.prospectIds
    .map((id) => leads.find((l) => l.id === id))
    .filter((l): l is NonNullable<typeof l> => !!l);

  return (
    <li className="py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-semibold">{company.name}</h2>
        {company.status === "confirmed" && company.siren && !searching && (
          <button
            type="button"
            onClick={() => setSearching(true)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            SIREN {company.siren} · changer
          </button>
        )}
      </div>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {people.slice(0, 3).map((p, i) => (
          <span key={p.id}>
            {i > 0 && ", "}
            <Link
              to="/app/people/$id"
              params={{ id: p.id }}
              className="hover:text-foreground hover:underline"
            >
              {p.name || "Sans nom"}
            </Link>
          </span>
        ))}
        {company.prospectIds.length > 3 && ` et ${company.prospectIds.length - 3} autres`}
      </p>

      <div className="mt-4">
        {searching || company.status === "unmatched" ? (
          <MatchPicker
            companyName={company.name}
            canCancel={searching}
            onCancel={() => setSearching(false)}
            onMatched={(siren) => {
              setSearching(false);
              onMatched(siren);
            }}
          />
        ) : company.status === "none" ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">Aucune entreprise retenue.</p>
            <button type="button" onClick={() => setSearching(true)} className={btn}>
              Chercher à nouveau
            </button>
          </div>
        ) : !signal ? (
          <button type="button" onClick={onLoadSignals} className={btn}>
            Voir les signaux
          </button>
        ) : signal.status === "loading" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> Recherche des
            signaux
          </p>
        ) : signal.status === "error" ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">{signal.message}</p>
            <button type="button" onClick={onLoadSignals} className={btn}>
              Réessayer
            </button>
          </div>
        ) : signal.data ? (
          <SignalsView
            data={signal.data}
            companyName={company.name}
            prospectIds={people.map((p) => p.id)}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Entreprise introuvable au répertoire.</p>
        )}
      </div>
    </li>
  );
}

function MatchPicker({
  companyName,
  canCancel,
  onCancel,
  onMatched,
}: {
  companyName: string;
  canCancel: boolean;
  onCancel: () => void;
  onMatched: (siren: string | null) => void;
}) {
  const [candidates, setCandidates] = useState<SirenCandidate[] | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async () => {
    setBusy(true);
    try {
      setCandidates(await searchCompanySiren({ data: { companyName } }));
    } catch (error) {
      toast.error(errorMessage(error, "La recherche a échoué."));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (siren: string | null) => {
    setBusy(true);
    try {
      await setCompanySiren({ data: { companyName, siren } });
      onMatched(siren);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (!candidates) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void search()} disabled={busy} className={btn}>
          {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
          Trouver l'entreprise
        </button>
        {canCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-10 text-sm text-muted-foreground hover:text-foreground"
          >
            Annuler
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <p className="text-sm">
        {candidates.length === 0
          ? "Aucune entreprise trouvée sous ce nom."
          : "Laquelle est la bonne ? Vérifiez la commune avant de choisir."}
      </p>
      {candidates.length > 0 && (
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
          {candidates.map((c) => (
            <li key={c.siren} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[
                    c.city && `${c.city}${c.postalCode ? ` (${c.postalCode})` : ""}`,
                    `SIREN ${c.siren}`,
                    c.createdOn && `créée en ${c.createdOn.slice(0, 4)}`,
                    !c.active && "cessée",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void choose(c.siren)}
                disabled={busy}
                className={btn}
              >
                C'est celle-ci
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" onClick={() => void choose(null)} disabled={busy} className={btn}>
          Aucune ne correspond
        </button>
        {canCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-10 text-sm text-muted-foreground hover:text-foreground"
          >
            Annuler
          </button>
        )}
      </div>
    </div>
  );
}

function SignalsView({
  data,
  companyName,
  prospectIds,
}: {
  data: CompanySignals;
  companyName: string;
  prospectIds: string[];
}) {
  const { updateLead } = useAppStore();
  const [planning, setPlanning] = useState(false);
  const [day, setDay] = useState("");
  const today = isoToDateInput(new Date().toISOString());
  const latest = data.signals[0];

  const plan = (value: string) => {
    const iso = dateInputToIso(value);
    if (!iso) return;
    for (const id of prospectIds) updateLead(id, { nextFollowUpAt: iso });
    setPlanning(false);
    toast.success(`Relance prévue : ${formatFollowUp(iso).toLowerCase()}`, {
      description: `${prospectIds.length} prospect${prospectIds.length > 1 ? "s" : ""}`,
    });
  };

  return (
    <div className="space-y-4">
      {data.alert && (
        <div
          role="alert"
          className="flex gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            {data.alert} <span className="font-medium">Ne pas relancer comme d'habitude.</span>
          </p>
        </div>
      )}
      {data.optOutProspecting && (
        <p className="text-[13px] text-muted-foreground">
          Cette entreprise s'est opposée à l'usage de ses données SIRENE pour la prospection.
        </p>
      )}

      {data.signals.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aucun événement publié ces deux dernières années.
        </p>
      ) : (
        <ul className="space-y-3">
          {data.signals.slice(0, 5).map((s, i) => (
            <li key={`${s.url}-${i}`} className="grid grid-cols-[6.5rem_1fr] gap-3 text-sm">
              <span className="tabular-nums text-muted-foreground">{formatSignalDate(s.date)}</span>
              <span>
                <span className="font-medium">{s.label}</span> · {s.summary}{" "}
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
                >
                  Source <ExternalLink className="size-3" />
                </a>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!data.alert && latest && (
          <button
            type="button"
            onClick={() => openAssistant({ prompt: buildHookPrompt(companyName, latest) })}
            className={btn}
          >
            Rédiger l'accroche
          </button>
        )}
        {!data.alert &&
          prospectIds.length > 0 &&
          (planning ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                plan(day);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="date"
                autoFocus
                min={today}
                value={day}
                aria-label="Date de la relance"
                onChange={(e) => setDay(e.target.value)}
                className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
              />
              <button type="submit" disabled={!day || day < today} className={btn}>
                Enregistrer
              </button>
              <button
                type="button"
                onClick={() => setPlanning(false)}
                className="h-10 text-sm text-muted-foreground hover:text-foreground"
              >
                Annuler
              </button>
            </form>
          ) : (
            <button type="button" onClick={() => setPlanning(true)} className={btn}>
              Planifier une relance
            </button>
          ))}
        <a
          href={data.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          Fiche officielle <ExternalLink className="size-3" />
        </a>
      </div>
    </div>
  );
}
