// frontend/routes/legal.confidentialite.tsx

import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/layout/legal-layout";
import { COMPANY } from "@/lib/legal/company";
import { F, ProcessorList } from "@/lib/legal/legal-field";

export const Route = createFileRoute("/legal/confidentialite")({
  head: () => ({
    meta: [
      { title: "Politique de confidentialité — Sonavit" },
      {
        name: "description",
        content:
          "Ce que Sonavit collecte, pourquoi, combien de temps, et comment exercer vos droits sur vos données personnelles.",
      },
    ],
  }),
  component: Page,
});

const sections = [
  { id: "donnees-collectees", title: "1. Données collectées" },
  { id: "finalites", title: "2. Finalités du traitement" },
  { id: "conservation", title: "3. Durée de conservation" },
  { id: "sous-traitants", title: "4. Sous-traitants" },
  { id: "droits", title: "5. Droits des utilisateurs" },
  { id: "contact-dpo", title: "6. Contact DPO / RGPD" },
];

function Page() {
  return (
    <LegalLayout
      eyebrow="Ressources légales"
      title="Politique de confidentialité"
      subtitle="Ce que nous collectons, pourquoi, et comment exercer vos droits sur vos données."
      lastUpdated={COMPANY.lastUpdated}
      sections={sections}
      currentHref="/legal/confidentialite"
    >
      <p>
        Cette politique décrit comment <strong>{COMPANY.name}</strong> (siège :{" "}
        <F v={COMPANY.address} />) traite les données personnelles collectées dans le cadre de
        l'utilisation de Sonavit (« le Service »), conformément au Règlement Général sur la
        Protection des Données (RGPD, article 13) et à la loi Informatique et Libertés.{" "}
        {COMPANY.name} est responsable de traitement pour les données de compte, de facturation et
        d'usage. Pour les données de prospection, elle agit comme sous-traitant de ses clients (voir
        l'<a href="/legal/dpa">accord de traitement</a>).
      </p>

      <section>
        <h2 id="donnees-collectees">1. Données collectées</h2>
        <p>Nous collectons les catégories de données suivantes :</p>
        <ul>
          <li>
            <strong>Données de compte :</strong> nom, adresse e-mail professionnelle, mot de passe
            (conservé sous forme hachée) ou identifiant de connexion Google, entreprise déclarée.
          </li>
          <li>
            <strong>Données de facturation :</strong> identité, adresse e-mail, plan et périodicité
            choisis, état et dates de l'abonnement, historique des paiements. Les données de carte
            sont saisies chez notre prestataire de paiement (Stripe) et ne sont jamais conservées
            par Sonavit.
          </li>
          <li>
            <strong>Données d'usage :</strong> journaux de connexion et traces techniques de
            sécurité, ainsi que le contenu que vous créez dans l'application (tâches, affaires,
            notes). Aucun outil de mesure d'audience n'est actif aujourd'hui.
          </li>
          <li>
            <strong>Données techniques :</strong> adresse IP, type d'appareil, navigateur, cookies
            strictement nécessaires. Voir la <a href="/legal/cookies">politique de cookies</a>.
          </li>
          <li>
            <strong>Données de prospection :</strong> données relatives aux prospects que vous
            importez, recherchez ou enrichissez via le Service. Pour cette catégorie, vous êtes
            responsable de traitement et {COMPANY.name} est votre sous-traitant.
          </li>
          <li>
            <strong>Connexions que vous activez :</strong> si vous connectez votre boîte Gmail, nous
            accédons aux messages et contacts nécessaires aux fonctions e-mail du Service (jetons
            d'accès conservés chiffrés). Si vous enregistrez une clé d'un fournisseur d'IA, elle est
            conservée chiffrée et n'est jamais renvoyée au navigateur.
          </li>
        </ul>
      </section>

      <section>
        <h2 id="finalites">2. Finalités du traitement</h2>
        <p>Les données sont traitées pour les finalités et sur les bases légales suivantes :</p>
        <ul>
          <li>
            fournir et maintenir l'accès au Service, gérer le compte : <em>exécution du contrat</em>{" "}
            (article 6.1.b du RGPD) ;
          </li>
          <li>
            gérer la relation contractuelle, la facturation et la comptabilité :{" "}
            <em>exécution du contrat</em> et <em>obligation légale</em> (article 6.1.c) ;
          </li>
          <li>
            assurer la sécurité des comptes et la prévention de la fraude, limiter les abus :{" "}
            <em>intérêt légitime</em> (article 6.1.f) ;
          </li>
          <li>
            répondre aux demandes adressées au support et informer des évolutions importantes du
            Service : <em>exécution du contrat</em> et <em>intérêt légitime</em> ;
          </li>
          <li>
            envoyer des e-mails depuis votre boîte Gmail connectée, utiliser l'assistant IA avec
            votre clé : <em>exécution du contrat</em>, à votre initiative ;
          </li>
          <li>
            cookies et traceurs non nécessaires : <em>consentement</em> (article 6.1.a). Aucun n'est
            utilisé aujourd'hui.
          </li>
        </ul>
        <p>
          Nous n'utilisons pas vos données de prospection pour entraîner des modèles d'intelligence
          artificielle et ne les revendons pas.
        </p>
      </section>

      <section>
        <h2 id="conservation">3. Durée de conservation</h2>
        <p>
          Les données de compte sont conservées tant que votre compte existe. Vous pouvez à tout
          moment exporter vos données, puis supprimer votre compte : la suppression efface alors
          immédiatement et définitivement votre profil, vos prospects, tâches, affaires, listes et
          les jetons et clés chiffrés, et met fin aux abonnements en cours. Résilier un abonnement
          n'efface pas le compte.
        </p>
        <ul>
          <li>
            <strong>Données de facturation :</strong> 10 ans à compter de la clôture de l'exercice,
            au titre des obligations comptables (article L123-22 du Code de commerce). Elles sont
            conservées chez Stripe et dans nos documents comptables, même après suppression du
            compte.
          </li>
          <li>
            <strong>Journaux de sécurité et journaux techniques :</strong> durée limitée fixée par
            l'hébergeur, à confirmer.
          </li>
          <li>
            <strong>Données de prospection :</strong> durée définie par le Client en tant que
            responsable de traitement ; elles sont supprimées avec le compte.
          </li>
          <li>
            <strong>Sauvegardes du fournisseur de base de données :</strong> des copies peuvent
            subsister le temps de leur rotation, durée à confirmer.
          </li>
        </ul>
      </section>

      <section>
        <h2 id="sous-traitants">4. Sous-traitants</h2>
        <p>
          Nous faisons appel aux prestataires suivants, chacun lié par un accord encadrant l'usage
          des données. Cette liste correspond aux services réellement utilisés par l'application ;
          ceux marqués « à confirmer » seront précisés dès vérification.
        </p>
        <ProcessorList processors={COMPANY.processors} />
        <p>
          Aucun outil de mesure d'audience ni de publicité n'est utilisé. Les transferts hors Union
          européenne reposent sur le Data Privacy Framework ou sur des clauses contractuelles types,
          selon le prestataire indiqué ci-dessus. Pour plus de détails, écrivez à l'adresse indiquée
          à la section 6.
        </p>
      </section>

      <section>
        <h2 id="droits">5. Droits des utilisateurs</h2>
        <p>
          Conformément au RGPD, vous disposez des droits suivants sur vos données personnelles :
          droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de
          portabilité, ainsi que le droit de définir des directives sur le sort de vos données après
          votre décès.
        </p>
        <p>
          Vous pouvez exporter vos données (fichier JSON) et supprimer votre compte vous-même depuis
          les réglages de votre compte, ou exercer vos droits en écrivant à l'adresse de contact
          ci-dessous. Une réponse vous sera apportée dans un délai maximum d'un mois, conformément
          au délai légal.
        </p>
        <p>
          Vous disposez également du droit d'introduire une réclamation auprès de la CNIL (
          <a href="https://www.cnil.fr">www.cnil.fr</a>, 3 place de Fontenoy, TSA 80715, 75334 Paris
          Cedex 07) si vous estimez que vos droits ne sont pas respectés.
        </p>
      </section>

      <section>
        <h2 id="contact-dpo">6. Contact DPO / RGPD</h2>
        <p>
          Aucun délégué à la protection des données (DPO) n'a été désigné à ce jour, cette
          désignation n'étant pas obligatoire pour notre activité. Pour toute question relative à
          cette politique ou à l'exercice de vos droits, écrivez à{" "}
          <a href={`mailto:${COMPANY.emails.privacy}`}>{COMPANY.emails.privacy}</a>.
        </p>
        <p>
          Adresse postale du responsable de traitement :{" "}
          <F v={COMPANY.address} pending="à compléter" />.
        </p>
      </section>
    </LegalLayout>
  );
}
