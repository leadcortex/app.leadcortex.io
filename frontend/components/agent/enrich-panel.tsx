// frontend/components/agent/enrich-panel.tsx
// Enrichissement compact : recherche en série au registre, confirmation une par une.

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { errorText, type Agent } from "./use-agent";

export function EnrichPanel({ agent }: { agent: Agent }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!agent.registry) agent.loadRegistry().catch((e) => setError(errorText(e)));
    // Chargement à l'ouverture seulement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const todo = agent.registry?.filter((c) => c.status === "unmatched") ?? [];
  const filled = agent.leads.filter((l) => l.location && l.location !== "—").length;

  if (!agent.registry) {
    return <p className="text-sm text-muted-foreground">{error || "Chargement…"}</p>;
  }
  return (
    <>
      <p className="text-sm tabular-nums">
        Ville renseignée sur {filled} fiches sur {agent.leads.length}.
      </p>
      {todo.length === 0 ? (
        <p className="text-sm text-muted-foreground">Rien à relier au registre.</p>
      ) : (
        <Button
          size="sm"
          className="self-start"
          disabled={agent.running}
          onClick={() => void agent.enrich()}
        >
          Chercher au registre ({todo.length})
        </Button>
      )}
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {todo.map((company) => (
          <li key={company.name} className="flex flex-col gap-1 py-2 text-sm">
            <span className="truncate font-medium">{company.name}</span>
            {agent.candidates[company.name]?.length === 0 && (
              <span className="text-xs text-muted-foreground">Introuvable au registre.</span>
            )}
            {agent.candidates[company.name]?.slice(0, 3).map((c) => (
              <span key={c.siren} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {[c.name, c.city, `SIREN ${c.siren}`, c.active ? null : "cessée"]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || agent.running}
                  onClick={() => {
                    setBusy(true);
                    agent
                      .confirmSiren(company, c)
                      .catch((e) => toast.error(errorText(e)))
                      .finally(() => setBusy(false));
                  }}
                >
                  C'est elle
                </Button>
              </span>
            ))}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        E-mails et téléphones : aucun fournisseur n'est encore branché.
      </p>
    </>
  );
}
