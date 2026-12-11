// frontend/components/landing/landing-cta.tsx

import { ArrowRight } from "./landing-icons";
import { SiteLink, routes } from "./landing-link";
import { SeaCurves } from "./landing-curves";

export function LandingCta() {
  return (
    <section className="lc-cta">
      <SeaCurves side="left" />
      <SeaCurves side="right" />
      <div className="relative flex flex-col items-center gap-6 px-4 text-center">
        <h2>
          Votre prochaine liste de clients <br />
          <em>tient en une phrase.</em>
        </h2>
        <p className="text-muted-foreground">Essai gratuit · Sans carte bancaire</p>
        <SiteLink to={routes.signup} className="lc-button lc-button-dark">
          Essayer gratuitement
          <ArrowRight size={16} />
        </SiteLink>
      </div>
    </section>
  );
}
