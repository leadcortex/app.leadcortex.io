// frontend/components/common/feature-not-ready.tsx

import { Link } from "@tanstack/react-router";

type Props = {
  /** Nom de la fonctionnalité affiché en titre (ex. « Académie »). */
  feature: string;
};

/**
 * Écran affiché à la place d'une fonctionnalité mise en pause
 * (voir frontend/lib/core/feature-flags.ts).
 */
export function FeatureNotReady({ feature }: Props) {
  return (
    <div className="flex h-full min-h-[60vh] w-full flex-col items-center justify-center gap-6 p-6 text-center">
      <img
        src="/illustrations/feature-not-ready.svg"
        alt=""
        aria-hidden="true"
        className="w-full max-w-md select-none"
        draggable={false}
        decoding="async"
      />
      <div className="max-w-md space-y-2">
        <h1 className="text-lg font-semibold text-foreground">{feature} : bientôt disponible</h1>
        <p className="text-sm text-muted-foreground">
          Cette fonctionnalité n'est pas encore prête à être publiée. Nous y travaillons et
          l'activerons dans une prochaine version.
        </p>
      </div>
      <Link
        to="/app"
        className="inline-flex items-center rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground shadow-sm hover:bg-muted"
      >
        Retour au tableau de bord
      </Link>
    </div>
  );
}
