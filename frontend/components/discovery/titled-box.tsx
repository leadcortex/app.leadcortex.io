// frontend/components/discovery/titled-box.tsx
// Titre à l'extérieur, contenu dans un cadre : même disposition pour toutes les sections
// des fiches de suggestion (entreprises et prospects).

import type { ReactNode } from "react";
import { cn } from "@/lib/core/utils";

export function TitledBox({
  title,
  aside,
  children,
  className,
  boxClassName,
}: {
  title: string;
  /** Petit texte à droite du titre (compteur, aide). */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  boxClassName?: string;
}) {
  return (
    <section className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h3 className="truncate text-xs font-medium text-muted-foreground">{title}</h3>
        {aside && <span className="shrink-0 text-xs text-muted-foreground">{aside}</span>}
      </div>
      <div className={cn("rounded-xl border border-border p-3", boxClassName)}>{children}</div>
    </section>
  );
}
