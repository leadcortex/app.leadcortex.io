// frontend/routes/legal.cgv.tsx

import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/layout/legal-layout";
import { COMPANY } from "@/lib/legal/company";
import { F } from "@/lib/legal/legal-field";

export const Route = createFileRoute("/legal/cgv")({
  head: () => ({
    meta: [
      { title: "Conditions Générales de Vente — Sonavit" },
      {
        name: "description",
        content:
          "Les conditions générales de vente de Sonavit : tarifs, paiement, résiliation, disponibilité et responsabilité.",
      },
    ],
  }),
  component: Page,
});

const sections = [
  { id: "objet", title: "1. Objet" },
  { id: "description-service", title: "2. Description du service SaaS" },
  { id: "tarifs-paiement", title: "3. Tarifs et paiement" },
  { id: "retractation", title: "4. Droit de rétractation (B2B)" },
  { id: "resiliation", title: "5. Résiliation" },
  { id: "disponibilite-sla", title: "6. Disponibilité et SLA" },
  { id: "limite-responsabilite", title: "7. Limite de responsabilité" },
  { id: "droit-applicable", title: "8. Droit applicable" },
];

function Page() {
  return (
    <LegalLayout
      eyebrow="Ressources légales"
      title="Conditions Générales de Vente"
      subtitle="Les modalités commerciales applicables à la souscription et à l'utilisation payante de Sonavit."
      lastUpdated={COMPANY.lastUpdated}
      sections={sections}
      currentHref="/legal/cgv"
    >
      <p>
        Les présentes Conditions Générales de Vente (« CGV ») régissent toute souscription à une
        offre payante de la plateforme Sonavit (« le Service »), éditée par{" "}
        <strong>{COMPANY.name}</strong>. Elles complètent les Conditions Générales d'Utilisation et
        prévalent sur celles-ci pour tout ce qui concerne les aspects commerciaux et financiers de
        la relation contractuelle.
      </p>

      <section>
        <h2 id="objet">1. Objet</h2>
        <p>
          Les présentes CGV ont pour objet de définir les conditions dans lesquelles{" "}
          <strong>{COMPANY.name}</strong> (forme juridique : <F v={COMPANY.legalForm} />, SIREN :{" "}
          <F v={COMPANY.siren} />, immatriculation : <F v={COMPANY.registry} />
          ), dont le siège social est situé <F v={COMPANY.address} />, commercialise l'accès au
          Service auprès de sa clientèle professionnelle (« le Client »). Le Service n'est pas
          destiné aux consommateurs.
        </p>
        <p>
          Toute souscription à une offre payante implique l'acceptation sans réserve des présentes
          CGV, à l'exclusion de toute autre condition, notamment celles pouvant figurer dans les
          documents du Client.
        </p>
      </section>

      <section>
        <h2 id="description-service">2. Description du service SaaS</h2>
        <p>
          Sonavit est un logiciel de prospection commerciale B2B fourni en mode SaaS (logiciel en
          tant que service), accessible par navigateur sans installation locale. Le Service permet
          notamment la recherche et l'enrichissement de données d'entreprises et de prospects, le
          suivi des prospects, des tâches et des affaires, la connexion d'une boîte e-mail et un
          assistant IA.
        </p>
        <p>
          Les fonctionnalités incluses dans chaque offre (Starter, Founder, Studio), ainsi que les
          quotas ou limites d'usage associés, sont ceux décrits sur la page tarifs en vigueur au
          moment de la souscription. Un essai gratuit de 7 jours peut être proposé lors de la
          première souscription.
        </p>
      </section>

      <section>
        <h2 id="tarifs-paiement">3. Tarifs et paiement</h2>
        <p>
          Les tarifs applicables sont ceux affichés sur la page tarifs du site à la date de la
          souscription, exprimés en euros <strong>hors taxes (HT)</strong>.{" "}
          {COMPANY.tvaMention ??
            "La TVA est ajoutée au taux en vigueur (20 % en France métropolitaine)."}{" "}
          Sonavit peut modifier ses tarifs : les nouveaux tarifs ne s'appliquent aux abonnements en
          cours qu'à compter du renouvellement suivant, après notification par e-mail au moins 30
          jours avant leur entrée en vigueur.
        </p>
        <p>
          Le paiement s'effectue en ligne par l'intermédiaire du prestataire de paiement Stripe,
          selon la périodicité choisie à la souscription (mensuelle ou annuelle), avec
          renouvellement automatique jusqu'à résiliation. Toute période commencée est due dans son
          intégralité. En cas d'échec de paiement, Sonavit peut suspendre l'accès au Service si la
          situation n'est pas régularisée dans les jours qui suivent la relance. Les pénalités de
          retard et l'indemnité forfaitaire de recouvrement de 40 € applicables aux professionnels
          sont détaillées dans les <a href="/legal/paiement">conditions de paiement</a>.
        </p>
      </section>

      <section>
        <h2 id="retractation">4. Droit de rétractation (B2B)</h2>
        <p>
          Le Service est réservé aux professionnels. Conformément à l'article L221-3 du Code de la
          consommation, le droit de rétractation prévu pour les consommateurs ne s'applique pas aux
          contrats conclus entre professionnels dans le cadre de leur activité principale. Les
          souscriptions réalisées par un Client agissant à titre professionnel ne bénéficient donc
          pas d'un droit de rétractation légal.
        </p>
        <p>
          Aucune politique commerciale de rétractation ou de remboursement n'est prévue au-delà de
          l'essai gratuit : le Client peut résilier avant la fin de l'essai pour ne pas être débité.
        </p>
      </section>

      <section>
        <h2 id="resiliation">5. Résiliation</h2>
        <p>
          Le Client peut résilier son abonnement à tout moment depuis son espace de facturation
          (portail de gestion de l'abonnement fourni par Stripe), la résiliation prenant effet à
          l'issue de la période en cours déjà payée, sans remboursement au prorata. L'abonnement
          annuel n'est pas remboursé au prorata.
        </p>
        <p>
          Sonavit peut résilier ou suspendre l'accès au Service en cas de manquement grave du Client
          à ses obligations contractuelles, notamment en cas de défaut de paiement non régularisé,
          après mise en demeure restée infructueuse pendant 15 jours, sauf urgence (fraude, atteinte
          à la sécurité du Service).
        </p>
      </section>

      <section>
        <h2 id="disponibilite-sla">6. Disponibilité et SLA</h2>
        <p>
          Sonavit met en œuvre les moyens raisonnables pour assurer la disponibilité du Service,
          hors opérations de maintenance et cas de force majeure. Aucun taux de disponibilité n'est
          garanti et aucune compensation financière n'est prévue en cas d'indisponibilité, sauf
          engagement écrit distinct.
        </p>
        <p>
          Le support est joignable à{" "}
          <a href={`mailto:${COMPANY.emails.general}`}>{COMPANY.emails.general}</a>, avec une
          réponse dans les meilleurs délais.
        </p>
      </section>

      <section>
        <h2 id="limite-responsabilite">7. Limite de responsabilité</h2>
        <p>
          Le Service est fourni avec une obligation de moyens. Sonavit ne saurait être tenue
          responsable des dommages indirects (perte de chiffre d'affaires, perte de clientèle, perte
          de données résultant d'une négligence du Client) subis par le Client dans le cadre de
          l'exécution du contrat.
        </p>
        <p>
          En tout état de cause, la responsabilité totale de Sonavit au titre des présentes CGV est
          plafonnée au montant total versé par le Client au titre des douze derniers mois, dans les
          limites permises par la loi.
        </p>
      </section>

      <section>
        <h2 id="droit-applicable">8. Droit applicable</h2>
        <p>
          Les présentes CGV sont soumises au droit français. À défaut de résolution amiable, tout
          litige relatif à leur validité, leur interprétation ou leur exécution sera porté devant le
          tribunal de commerce compétent du lieu du siège social de l'éditeur, y compris en cas de
          pluralité de défendeurs ou d'appel en garantie.
        </p>
      </section>
    </LegalLayout>
  );
}
