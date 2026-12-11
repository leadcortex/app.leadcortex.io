// frontend/components/landing/landing-personas.tsx

import { ArrowRight } from "./landing-icons";
import { SiteLink, routes } from "./landing-link";

const ps = [
  {
    t: "Founders solo",
    plan: "Plan Starter",
    d: "Vous prospectez entre deux rendez-vous clients.",
  },
  { t: "Duos", plan: "Plan Founder", d: "Un qui cherche, un qui relance, sur la même liste." },
  {
    t: "Équipes commerciales",
    plan: "Plan Studio",
    d: "Rôles, listes partagées et séquences pour toute l'équipe.",
  },
  {
    t: "Équipes techniques",
    plan: "Plan Studio · API",
    d: "Branchez Sonavit à vos outils par l'API.",
  },
];

export function LandingPersonas() {
  return (
    <section id="personas" className="lc-section bg-surface">
      <div className="lc-container">
        <h2>
          Seul, à deux <em>ou en équipe.</em>
        </h2>
        <p className="mt-4 text-lg text-muted-foreground">
          Le même outil, avec un forfait adapté à la taille de votre équipe.
        </p>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {ps.map((p) => (
            <SiteLink key={p.t} to={routes.pricing} className="lc-card group">
              <span className="text-xs font-medium text-primary">{p.plan}</span>
              <span className="flex items-center justify-between gap-2 text-xl font-semibold">
                {p.t}
                <ArrowRight
                  size={16}
                  className="shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                />
              </span>
              <span className="text-sm leading-relaxed text-muted-foreground">{p.d}</span>
            </SiteLink>
          ))}
        </div>
      </div>
    </section>
  );
}
