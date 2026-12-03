// frontend/components/people/why-now-badge.tsx
//
// Badge discret sur la fiche prospect : seulement si l'entreprise a un SIREN
// confirmé et un événement public récent (sinon rien, et aucun appel externe).

import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Badge } from "@/components/common/ui-primitives";
import { getCompanySignals } from "@server/why-now/why-now.functions";
import type { CompanySignals } from "@shared/domain/why-now";

export function WhyNowBadge({ companyName }: { companyName: string }) {
  const [data, setData] = useState<CompanySignals | null>(null);

  useEffect(() => {
    const name = companyName.trim();
    setData(null);
    if (!name || name === "—") return;
    let alive = true;
    getCompanySignals({ data: { companyName: name } })
      .then((result) => alive && setData(result))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [companyName]);

  if (!data || (!data.alert && data.signals.length === 0)) return null;
  return (
    <Link to="/app/people/signals" title={data.alert ?? data.signals[0]?.summary}>
      <Badge tone={data.alert ? "warning" : "muted"}>
        {data.alert ? "Ne pas relancer comme d'habitude" : `Signal : ${data.signals[0]?.label}`}
      </Badge>
    </Link>
  );
}
