// frontend/components/landing/landing-docs.tsx

import { Archive, Rocket, Search, type Icon } from "@/components/icons";
import { SiteLink, routes } from "./landing-link";

const docs: { t: string; d: string; to: string; icon: Icon }[] = [
  {
    t: "Bien démarrer sur Sonavit",
    d: "Créer votre espace, importer une liste, lancer une première recherche.",
    to: routes.docsStart,
    icon: Rocket,
  },
  {
    t: "Recherche en une phrase",
    d: "Comment écrire une phrase qui donne les bons résultats.",
    to: routes.docsSearch,
    icon: Search,
  },
  {
    t: "Le registre public",
    d: "Ce que contient une fiche, et d'où viennent les données.",
    to: routes.docsEnrichment,
    icon: Archive,
  },
];

export function LandingDocs() {
  return (
    <section id="resources" className="lc-section bg-surface">
      <div className="lc-container">
        <h2>
          Pour <em>bien démarrer.</em>
        </h2>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {docs.map((p) => (
            <SiteLink key={p.t} to={p.to} className="lc-card">
              <span className="lc-icon-tile">
                <p.icon size={20} />
              </span>
              <span className="mt-2 text-xl font-semibold">{p.t}</span>
              <span className="flex-1 text-sm leading-relaxed text-muted-foreground">{p.d}</span>
              <span className="lc-text-link mt-2">Lire le guide</span>
            </SiteLink>
          ))}
        </div>
      </div>
    </section>
  );
}
