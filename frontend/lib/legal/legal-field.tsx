// frontend/lib/legal/legal-field.tsx

import type { ReactNode } from "react";
import type { Processor } from "@/lib/legal/company";

/** Affiche la valeur, ou un repère discret tant que le champ de company.ts est null. */
export function F({
  v,
  pending = "en cours d'immatriculation",
}: {
  v: string | null;
  pending?: string;
}): ReactNode {
  if (v) return <strong>{v}</strong>;
  return <span className="text-muted-foreground italic">({pending})</span>;
}

/** Liste des sous-traitants de company.ts, partagée par la confidentialité et le DPA. */
export function ProcessorList({ processors }: { processors: readonly Processor[] }) {
  return (
    <ul>
      {processors.map((p) => (
        <li key={p.name}>
          <strong>{p.name}</strong>
          {p.usage === "optional"
            ? " (seulement si vous utilisez la fonction concernée)"
            : ""} : {p.purpose}. <em>Données :</em> {p.data}. <em>Localisation :</em> {p.location}.{" "}
          <em>Transfert hors UE :</em> {p.transfer}.
        </li>
      ))}
    </ul>
  );
}
