// frontend/components/landing/landing-docs.tsx

import { ArrowRight } from "./landing-icons";
import { SiteLink, routes } from "./landing-link";

const docs = [
  {
    by: "Démarrage",
    t: "Bien démarrer sur Sonavit",
    d: "Créer votre espace, importer une liste, lancer une première recherche.",
    to: routes.docsStart,
  },
  {
    by: "Prospection",
    t: "Recherche par langage naturel",
    d: "Comment écrire une phrase qui donne les bons résultats.",
    to: routes.docsSearch,
  },
  {
    by: "Enrichissement",
    t: "Comprendre le registre public",
    d: "Ce que contient une fiche, et d'où viennent les données.",
    to: routes.docsEnrichment,
  },
];

export function LandingDocs() {
  return (
    <section id="resources" className="lc-section bg-surface">
      <div className="lc-container">
        <h2>
          Pour <em>bien démarrer.</em>
        </h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {docs.map((p) => (
            <SiteLink key={p.t} to={p.to} className="lc-card group">
              <span className="text-xs font-medium text-primary">{p.by}</span>
              <span className="text-xl font-semibold">{p.t}</span>
              <span className="flex-1 text-sm leading-relaxed text-muted-foreground">{p.d}</span>
              <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary">
                Lire le guide <ArrowRight size={16} />
              </span>
            </SiteLink>
          ))}
        </div>
      </div>
    </section>
  );
}
