// frontend/routes/legal.dpa.tsx

import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/layout/legal-layout";
import { COMPANY } from "@/lib/legal/company";
import { ProcessorList } from "@/lib/legal/legal-field";

export const Route = createFileRoute("/legal/dpa")({
  head: () => ({
    meta: [
      { title: "Accord de traitement des données (DPA) — Sonavit" },
      {
        name: "description",
        content:
          "L'accord de traitement des données de Sonavit : rôle, sous-traitants ultérieurs, garanties de sécurité et assistance RGPD.",
      },
    ],
  }),
  component: Page,
});

const sections = [
  { id: "objet", title: "1. Objet et rôles" },
  { id: "instructions", title: "2. Instructions documentées" },
  { id: "sous-traitants", title: "3. Sous-traitants ultérieurs" },
  { id: "securite", title: "4. Mesures de sécurité" },
  { id: "assistance", title: "5. Assistance et notification" },
  { id: "audit", title: "6. Droit d'audit" },
  { id: "restitution", title: "7. Restitution et suppression" },
  { id: "activation", title: "8. Comment l'activer" },
];

function Page() {
  return (
    <LegalLayout
      eyebrow="Ressources légales"
      title="Accord de traitement des données"
      subtitle="Pour les équipes soumises au RGPD ou qui doivent documenter leur revue fournisseur."
      lastUpdated={COMPANY.lastUpdated}
      sections={sections}
      currentHref="/legal/dpa"
    >
      <p>
        Ce document (« DPA », Data Processing Agreement) complète les CGU lorsque Sonavit agit en
        tant que sous-traitant au sens de l'article 28 du RGPD, pour les données de prospection que
        vous importez ou collectez via le Service. Il s'applique automatiquement à tout client
        professionnel, sans démarche supplémentaire, et peut être cité tel quel dans votre registre
        des traitements ou votre revue fournisseur.
      </p>

      <section>
        <h2 id="objet">1. Objet et rôles</h2>
        <p>
          Vous agissez en tant que <strong>responsable de traitement</strong> pour les données de
          prospection que vous traitez via Sonavit (contacts, entreprises, historique d'échanges).
          Sonavit agit en tant que <strong>sous-traitant</strong>, et traite ces données
          exclusivement pour exécuter les instructions documentées correspondant aux fonctionnalités
          du Service que vous activez.
        </p>
      </section>

      <section>
        <h2 id="instructions">2. Instructions documentées</h2>
        <p>
          Les instructions du responsable de traitement sont matérialisées par votre paramétrage du
          Service : recherches lancées, enrichissements déclenchés, séquences configurées, workflows
          activés. Sonavit ne traite ces données à aucune autre fin, et notamment pas à des fins
          d'entraînement de modèles d'intelligence artificielle propriétaires.
        </p>
      </section>

      <section>
        <h2 id="sous-traitants">3. Sous-traitants ultérieurs</h2>
        <p>
          {COMPANY.name} fait appel aux sous-traitants ultérieurs suivants, chacun lié par un
          contrat ou des conditions imposant des garanties équivalentes à celles du présent accord.
          Les services marqués « seulement si vous utilisez la fonction concernée » ne reçoivent des
          données que si vous activez la fonction (connexion Gmail, assistant IA, carte,
          enrichissement). Vous êtes informé de tout ajout, avec la possibilité de vous y opposer en
          écrivant à <a href={`mailto:${COMPANY.emails.legal}`}>{COMPANY.emails.legal}</a>.
        </p>
        <ProcessorList processors={COMPANY.processors} />
      </section>

      <section>
        <h2 id="securite">4. Mesures de sécurité</h2>
        <p>
          Chiffrement en transit (TLS), chiffrement applicatif des jetons de connexion et des clés
          API enregistrées, isolation des données de chaque compte au niveau de la base de données,
          gestion des accès selon le principe du moindre privilège, limitation du débit des
          requêtes. Le détail complet est disponible sur la page <a href="/security">Sécurité</a>.
        </p>
      </section>

      <section>
        <h2 id="assistance">5. Assistance et notification</h2>
        <p>
          Sonavit vous assiste dans le respect de vos obligations RGPD : réponse aux demandes
          d'exercice de droits concernant les données que vous traitez, mise à disposition des
          informations nécessaires à votre analyse d'impact si requise. En cas de violation de
          données affectant vos données de prospection, vous êtes notifié dans les meilleurs délais
          et au plus tard 72 heures après la détection de l'incident.
        </p>
      </section>

      <section>
        <h2 id="audit">6. Droit d'audit</h2>
        <p>
          Vous pouvez demander une revue documentaire des mesures de sécurité en vigueur. Un audit
          sur site ou par un tiers indépendant peut être organisé sur demande écrite préalable,
          selon des modalités raisonnables convenues entre les parties.
        </p>
      </section>

      <section>
        <h2 id="restitution">7. Restitution et suppression</h2>
        <p>
          Avant ou après la fin du contrat, vous pouvez exporter vos données depuis le Service. La
          suppression de votre compte efface immédiatement et définitivement vos données de
          prospection chez {COMPANY.name}, sauf obligation légale contraire ; des copies peuvent
          subsister le temps de la rotation des sauvegardes du fournisseur de base de données (durée
          à confirmer). Voir la <a href="/legal/confidentialite">politique de confidentialité</a>.
        </p>
      </section>

      <section>
        <h2 id="activation">8. Comment l'activer formellement</h2>
        <p>
          Ce DPA s'applique de plein droit à tout usage professionnel du Service. Si votre processus
          interne exige une version signée nominativement, écrivez à{" "}
          <a href={`mailto:${COMPANY.emails.legal}`}>{COMPANY.emails.legal}</a> en précisant votre
          raison sociale : une version contresignée vous est envoyée sous 5 jours ouvrés.
        </p>
      </section>
    </LegalLayout>
  );
}
