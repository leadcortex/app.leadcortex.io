// frontend/components/landing/landing-pricing.tsx
// Du plus cher au moins cher, sans badge : le prix par personne montre seul lequel est le plus rentable.

import { PLANS } from "@/lib/data/pricing-strategy";
import { Check } from "./landing-icons";
import { SiteLink, routes } from "./landing-link";

const points: Record<string, string[]> = {
  starter: ["Un utilisateur", "Modèles IA inclus", "Gmail et Outlook"],
  founder: ["Deux utilisateurs", "Séquences illimitées", "Workflows"],
  studio: ["Cinq utilisateurs, avec rôles", "Accès API", "Plusieurs workspaces"],
};

const euros = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function LandingPricing() {
  const plans = [...PLANS].sort((a, b) => b.monthlyPrice - a.monthlyPrice);
  return (
    <section id="pricing" className="lc-section">
      <div className="lc-container">
        <h2>
          Un prix qui <em>baisse quand vous restez.</em>
        </h2>
        <p className="mt-4 text-lg text-muted-foreground">
          Sans engagement, et moins cher si vous payez à l'année.
        </p>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className="lc-card gap-6 p-8">
              <div className="flex flex-col gap-2">
                <h3 className="text-[28px] leading-none">{p.name}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{p.tagline}</p>
              </div>
              <p className="flex items-baseline gap-2">
                <span className="font-display text-5xl tabular-nums">
                  {euros(p.monthlyPrice)} €
                </span>
                <span className="text-sm text-muted-foreground">/mois</span>
              </p>
              <dl className="lc-facts">
                <div>
                  <dt>Par personne</dt>
                  <dd className="tabular-nums">{euros(p.monthlyPrice / p.seats)} €/mois</dd>
                </div>
                <div>
                  <dt>Économie à l'année</dt>
                  <dd className="tabular-nums">{euros(p.annualSavings)} €</dd>
                </div>
              </dl>
              <ul className="flex flex-1 flex-col gap-2">
                {points[p.id]?.map((x) => (
                  <li key={x} className="flex items-start gap-2 text-sm">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2.5} />
                    {x}
                  </li>
                ))}
              </ul>
              <SiteLink to={routes.signup} className="lc-button lc-button-dark">
                Commencer avec {p.name}
              </SiteLink>
            </div>
          ))}
        </div>
        <SiteLink to={routes.pricing} className="lc-text-link mt-8 inline-block">
          Voir le détail des forfaits
        </SiteLink>
      </div>
    </section>
  );
}
