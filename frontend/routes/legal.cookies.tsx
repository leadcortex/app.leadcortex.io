// frontend/routes/legal.cookies.tsx

import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/layout/legal-layout";
import { NECESSARY_INVENTORY } from "@/lib/consent/consent-config";
import { COMPANY } from "@/lib/legal/company";

export const Route = createFileRoute("/legal/cookies")({
  head: () => ({
    meta: [
      { title: "Politique de cookies — Sonavit" },
      {
        name: "description",
        content:
          "Les cookies et traceurs utilisés sur le site et l'application Sonavit, et comment gérer vos préférences.",
      },
    ],
  }),
  component: Page,
});

const sections = [
  { id: "definition", title: "1. Qu'est-ce qu'un cookie" },
  { id: "categories", title: "2. Les cookies utilisés" },
  { id: "duree", title: "3. Durée de conservation" },
  { id: "gestion", title: "4. Gérer vos préférences" },
];

function Page() {
  return (
    <LegalLayout
      eyebrow="Ressources légales"
      title="Politique de cookies"
      subtitle="Les traceurs utilisés sur le site et l'application, sans plus ni moins."
      lastUpdated={COMPANY.lastUpdated}
      sections={sections}
      currentHref="/legal/cookies"
    >
      <p>
        Sonavit utilise un nombre volontairement restreint de cookies : uniquement des cookies
        strictement nécessaires au fonctionnement du service. Nous ne déposons aucun traceur
        publicitaire ni outil de mesure d'audience, et ne revendons aucune donnée de navigation.
      </p>

      <section>
        <h2 id="definition">1. Qu'est-ce qu'un cookie</h2>
        <p>
          Un cookie est un petit fichier déposé sur votre appareil lors de la visite d'un site, qui
          permet de conserver une information (session connectée, préférence d'affichage) entre deux
          pages ou deux visites. Le stockage local du navigateur joue un rôle comparable.
        </p>
      </section>

      <section>
        <h2 id="categories">2. Les cookies utilisés</h2>
        <p>
          Les traceurs suivants sont strictement nécessaires : ils ne demandent pas de consentement
          préalable (article 82 de la loi Informatique et Libertés).
        </p>
        <ul>
          {NECESSARY_INVENTORY.map((item) => (
            <li key={item.name}>
              <strong>{item.name}</strong> ({item.kind === "cookie" ? "cookie" : "stockage local"})
              : {item.purpose}
            </li>
          ))}
        </ul>
        <p>
          <strong>Mesure d'audience, marketing, services tiers intégrés :</strong> aucun outil de ce
          type n'est actif aujourd'hui. Si nous en ajoutons un, il ne sera activé qu'avec votre
          consentement, que vous pourrez refuser ou retirer aussi simplement que l'accepter.
        </p>
        <p>
          <strong>Polices Google Fonts :</strong> actuellement, les polices du site sont chargées
          depuis les serveurs de Google, ce qui transmet votre adresse IP à Google lors de
          l'affichage des pages. Ce chargement ne dépose pas de cookie de notre part. Nous prévoyons
          de les héberger nous-mêmes prochainement, ce qui supprimera cet échange.
        </p>
        <p>
          <strong>Carte et paiement :</strong> l'affichage de la carte appelle le service de fonds
          de carte OpenFreeMap, et la page de paiement est fournie par Stripe, qui peut déposer ses
          propres traceurs techniques de sécurité et de prévention de la fraude. Voir la{" "}
          <a href="/legal/confidentialite#sous-traitants">politique de confidentialité</a>.
        </p>
      </section>

      <section>
        <h2 id="duree">3. Durée de conservation</h2>
        <p>
          Les durées de chaque traceur sont indiquées ci-dessus. Vos choix de cookies (cookie
          lc_consent) sont conservés 6 mois, conformément aux recommandations de la CNIL, avant de
          vous être redemandés.
        </p>
      </section>

      <section>
        <h2 id="gestion">4. Gérer vos préférences</h2>
        <p>
          Vous pouvez à tout moment modifier vos préférences de cookies non essentiels depuis le
          bandeau affiché lors de votre première visite, ou en supprimant les cookies et les données
          du site depuis les réglages de votre navigateur. Le blocage des cookies strictement
          nécessaires peut empêcher le bon fonctionnement de l'application (perte de session
          notamment).
        </p>
      </section>
    </LegalLayout>
  );
}
