// frontend/routes/legal.mentions-legales.tsx

import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/layout/legal-layout";
import { COMPANY } from "@/lib/legal/company";
import { F } from "@/lib/legal/legal-field";

export const Route = createFileRoute("/legal/mentions-legales")({
  head: () => ({
    meta: [
      { title: "Mentions légales — Sonavit" },
      {
        name: "description",
        content: "Éditeur, hébergeur et directeur de publication du site Sonavit.",
      },
    ],
  }),
  component: Page,
});

const sections = [
  { id: "editeur", title: "1. Éditeur du site" },
  { id: "hebergeur", title: "2. Hébergement" },
  { id: "publication", title: "3. Directeur de publication" },
  { id: "propriete", title: "4. Propriété intellectuelle" },
  { id: "mediation", title: "5. Médiation" },
];

function Page() {
  return (
    <LegalLayout
      eyebrow="Ressources légales"
      title="Mentions légales"
      subtitle="Les informations d'identification requises pour tout site accessible depuis la France."
      lastUpdated={COMPANY.lastUpdated}
      sections={sections}
      currentHref="/legal/mentions-legales"
    >
      <p>
        Conformément à la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie
        numérique, les informations suivantes sont mises à disposition des utilisateurs du site{" "}
        <em>sonavit.com</em>.
      </p>

      <section>
        <h2 id="editeur">1. Éditeur du site</h2>
        <p>
          <strong>{COMPANY.name}</strong>
          <br />
          Forme juridique : <F v={COMPANY.legalForm} />
          <br />
          Capital social : <F v={COMPANY.capital} />
          <br />
          Siège social : <F v={COMPANY.address} />
          <br />
          SIREN : <F v={COMPANY.siren} />, immatriculation (RCS / RNE) : <F v={COMPANY.registry} />
          <br />
          N° de TVA intracommunautaire : <F v={COMPANY.vatNumber} pending="à compléter" />
          <br />
          Contact :{" "}
          <a href={`mailto:${COMPANY.contactEmail ?? COMPANY.emails.general}`}>
            {COMPANY.contactEmail ?? COMPANY.emails.general}
          </a>
        </p>
        {COMPANY.tvaMention && <p>{COMPANY.tvaMention}</p>}
      </section>

      <section>
        <h2 id="hebergeur">2. Hébergement</h2>
        <p>
          Le site et l'application sont hébergés par <strong>{COMPANY.host.name}</strong> (
          {COMPANY.host.website}), société américaine. Adresse postale :{" "}
          <F v={COMPANY.host.address} pending="à compléter" />. La base de données et les autres
          prestataires techniques sont détaillés dans la{" "}
          <a href="/legal/confidentialite#sous-traitants">politique de confidentialité</a>.
        </p>
      </section>

      <section>
        <h2 id="publication">3. Directeur de publication</h2>
        <p>
          Le directeur de la publication est{" "}
          <F v={COMPANY.publicationDirector} pending="à compléter" />, représentant légal de{" "}
          {COMPANY.name}.
        </p>
      </section>

      <section>
        <h2 id="propriete">4. Propriété intellectuelle</h2>
        <p>
          L'ensemble des éléments composant le site (textes, structure, identité visuelle, logo) est
          protégé au titre du droit d'auteur et du droit des marques. Toute reproduction non
          autorisée est susceptible de constituer une contrefaçon.
        </p>
      </section>

      <section>
        <h2 id="mediation">5. Médiation</h2>
        <p>
          Le Service est réservé aux professionnels : le dispositif de médiation de la consommation
          (articles L. 611-1 et suivants du Code de la consommation) ne s'applique pas. Pour toute
          réclamation, écrivez à{" "}
          <a href={`mailto:${COMPANY.emails.legal}`}>{COMPANY.emails.legal}</a> ; nous cherchons une
          solution amiable avant toute action en justice.
        </p>
      </section>
    </LegalLayout>
  );
}
