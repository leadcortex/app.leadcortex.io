// frontend/components/landing/landing-logos.tsx
// Ancien bandeau concurrents + bandeau outils, fusionnés en un seul défilement.

import {
  ApolloLogo,
  ClayLogo,
  HunterLogo,
  LemlistLogo,
} from "@/components/marketing/pricing-logos";

const competitors = [
  { label: "Apollo", Logo: ApolloLogo },
  { label: "Clay", Logo: ClayLogo },
  { label: "Lemlist", Logo: LemlistLogo },
  { label: "Hunter", Logo: HunterLogo },
];
const tools = ["Gmail", "Outlook", "LinkedIn", "WhatsApp", "Anthropic", "OpenAI", "Mistral"];

export function LandingLogos() {
  return (
    <section className="py-12" aria-labelledby="logos-title">
      <p id="logos-title" className="px-4 text-center text-sm text-muted-foreground">
        L'alternative aux outils enterprise, branchée sur ceux que vous utilisez déjà
      </p>
      <div className="lc-marquee mt-6" aria-hidden="true">
        <div className="lc-marquee-track">
          {[0, 1].map((copy) => (
            <div key={copy} className="lc-marquee-group">
              {competitors.map(({ label, Logo }) => (
                <span key={label} className="lc-brand-chip">
                  <Logo className="size-5" />
                  {label}
                </span>
              ))}
              <span className="lc-brand-chip">·</span>
              {tools.map((t) => (
                <span key={t} className="lc-brand-chip lc-brand-chip-soft">
                  {t}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
