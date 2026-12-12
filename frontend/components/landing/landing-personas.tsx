// frontend/components/landing/landing-personas.tsx

import { Code, User, Users, UsersRound, type Icon } from "@/components/icons";
import { SiteLink, routes } from "./landing-link";

const ps: { t: string; plan: string; d: string; icon: Icon }[] = [
  { t: "Seul", plan: "Starter", d: "Vous prospectez entre deux rendez-vous clients.", icon: User },
  {
    t: "À deux",
    plan: "Founder",
    d: "Un qui cherche, un qui relance, sur la même liste.",
    icon: Users,
  },
  {
    t: "Équipe commerciale",
    plan: "Studio",
    d: "Rôles, listes partagées et séquences pour toute l'équipe.",
    icon: UsersRound,
  },
  {
    t: "Équipe technique",
    plan: "Studio · API",
    d: "Branchez Sonavit à vos outils par l'API.",
    icon: Code,
  },
];

export function LandingPersonas() {
  return (
    <section id="personas" className="lc-section bg-surface">
      <div className="lc-container">
        <h2>
          Seul, à deux <em>ou en équipe.</em>
        </h2>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ps.map((p) => (
            <SiteLink key={p.t} to={routes.pricing} className="lc-card">
              <span className="lc-icon-tile">
                <p.icon size={20} />
              </span>
              <span className="mt-2 text-xl font-semibold">{p.t}</span>
              <span className="text-sm leading-relaxed text-muted-foreground">{p.d}</span>
              <span className="mt-auto pt-2 text-xs font-medium text-primary">
                Forfait {p.plan}
              </span>
            </SiteLink>
          ))}
        </div>
      </div>
    </section>
  );
}
