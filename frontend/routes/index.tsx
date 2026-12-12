// frontend/routes/index.tsx

import { createFileRoute } from "@tanstack/react-router";
import "@/components/landing/landing.css";
import { LandingNav } from "@/components/landing/landing-nav";
import { LandingHero } from "@/components/landing/landing-hero";
import { LandingLogos } from "@/components/landing/landing-logos";
import { LandingHow } from "@/components/landing/landing-how";
import { LandingPersonas } from "@/components/landing/landing-personas";
import { LandingPricing } from "@/components/landing/landing-pricing";
import { LandingDocs } from "@/components/landing/landing-docs";
import { LandingFaq } from "@/components/landing/landing-faq";
import { LandingCta } from "@/components/landing/landing-cta";
import { LandingFooter } from "@/components/landing/landing-footer";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sonavit · Trouvez vos prochains clients B2B en une phrase" },
      {
        name: "description",
        content:
          "Décrivez votre client idéal en une phrase : Sonavit trouve les entreprises, complète leurs fiches avec le registre public et prépare un premier message.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="lc-page text-foreground">
      <LandingNav />
      <main>
        <LandingHero />
        <LandingLogos />
        <LandingHow />
        <LandingPersonas />
        <LandingPricing />
        <LandingDocs />
        <LandingFaq />
        <LandingCta />
      </main>
      <LandingFooter />
    </div>
  );
}
