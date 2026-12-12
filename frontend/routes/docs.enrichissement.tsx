// frontend/routes/docs.enrichissement.tsx
// L'ancienne page (crédits et waterfall de fournisseurs, pas encore branchés) est rangée
// dans mis-de-cote/frontend/routes/docs.enrichissement.tsx.

import { createFileRoute, Link } from "@tanstack/react-router";
import { DocsLayout, DocCallout } from "@/components/layout/docs-layout";

export const Route = createFileRoute("/docs/enrichissement")({
  head: () => ({
    meta: [
      { title: "Comprendre l'enrichissement, Documentation" },
      {
        name: "description",
        content:
          "Ce que le registre public des entreprises ajoute à vos fiches prospects sur Sonavit, et comment ces données servent vos séquences IA.",
      },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <DocsLayout
      eyebrow="Démarrage"
      title="Comprendre l'enrichissement"
      description="Ce que le registre public ajoute à vos fiches, et ce qui arrive ensuite."
      currentHref="/docs/enrichissement"
      readingTime="2 min"
    >
      <p>
        L'enrichissement complète vos fiches prospects avec des informations sur leur entreprise.
        Aujourd'hui, Sonavit s'appuie sur le registre public des entreprises françaises (SIRENE),
        gratuit et sans limite de crédits.
      </p>

      <h2 id="etapes">Comment ça marche</h2>
      <ol>
        <li>
          Ouvrez la page <em>Enrichissement</em> : elle liste les entreprises de vos prospects.
        </li>
        <li>
          Cliquez sur « Chercher au registre » : Sonavit propose les entreprises qui correspondent.
        </li>
        <li>Choisissez la bonne avec « C'est elle ».</li>
      </ol>

      <h2 id="donnees">Ce qui est ajouté</h2>
      <ul>
        <li>La ville du siège, si la fiche n'en a pas.</li>
        <li>La taille de l'entreprise (tranche d'effectif salarié).</li>
        <li>Le secteur d'activité (section et code NAF).</li>
      </ul>
      <p>
        Une information déjà saisie n'est jamais remplacée. La taille et le secteur sont repris par
        l'IA pour personnaliser vos <Link to="/docs/sequences">séquences</Link>.
      </p>
      <DocCallout tone="success" title="Respect des choix des entreprises">
        <p>
          Une entreprise qui s'oppose à la prospection commerciale dans le registre est reliée, mais
          seule la ville de son siège peut être ajoutée à vos fiches. Aucune donnée personnelle
          (adresse, dirigeants) n'est reprise.
        </p>
      </DocCallout>

      <h2 id="contacts">Et les e-mails et téléphones ?</h2>
      <p>
        La recherche d'e-mails et de numéros de téléphone demande un fournisseur de données payant.
        Elle n'est pas encore disponible ; cette page sera mise à jour quand elle le sera.
      </p>
    </DocsLayout>
  );
}
