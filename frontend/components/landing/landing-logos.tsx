// frontend/components/landing/landing-logos.tsx
// Bandeaux qui défilent en sens alterné : concurrents, outils, modèles d'IA.

import type * as React from "react";
import {
  ApolloLogo,
  ClayLogo,
  HunterLogo,
  LemlistLogo,
} from "@/components/marketing/pricing-logos";
import { GmailLogo, OutlookLogo } from "@/components/mailbox/provider-logos";
import {
  AnthropicLogo,
  DeepSeekLogo,
  GeminiLogo,
  MistralLogo,
  OpenAILogo,
} from "@/components/ai-assistant/provider-logos";
import { Linkedin } from "@/components/icons";

type Item = { label: string; logo: React.ReactNode };

const bands: { title: string; reverse?: boolean; items: Item[] }[] = [
  {
    title: "L'alternative à",
    items: [
      { label: "Apollo", logo: <ApolloLogo className="size-9" /> },
      { label: "Clay", logo: <ClayLogo className="size-9" /> },
      { label: "Lemlist", logo: <LemlistLogo className="size-9" /> },
      { label: "Hunter", logo: <HunterLogo className="size-9" /> },
    ],
  },
  {
    title: "Envoie depuis",
    reverse: true,
    items: [
      { label: "Gmail", logo: <GmailLogo className="size-9" /> },
      { label: "Outlook", logo: <OutlookLogo className="size-9" /> },
      { label: "LinkedIn", logo: <Linkedin size={36} color="#0A66C2" /> },
    ],
  },
  {
    title: "Écrit avec",
    items: [
      { label: "Claude", logo: <AnthropicLogo size={36} /> },
      { label: "ChatGPT", logo: <OpenAILogo size={36} /> },
      { label: "Gemini", logo: <GeminiLogo size={36} /> },
      { label: "Mistral", logo: <MistralLogo size={36} /> },
      { label: "DeepSeek", logo: <DeepSeekLogo size={36} /> },
    ],
  },
];

export function LandingLogos() {
  return (
    <section aria-label="Concurrents et outils compatibles" className="lc-bands">
      {bands.map((b) => (
        <div key={b.title} className="lc-band">
          <p className="lc-band-title">{b.title}</p>
          <div className="lc-marquee" aria-label={b.items.map((i) => i.label).join(", ")}>
            {/* Chaque groupe fait au moins la largeur de l'écran : un logo n'y apparaît jamais deux fois. */}
            <div className={`lc-marquee-track ${b.reverse ? "lc-marquee-reverse" : ""}`}>
              {[0, 1].map((copy) => (
                <ul key={copy} className="lc-marquee-group" aria-hidden={copy === 1}>
                  {b.items.map((i) => (
                    <li key={i.label} className="lc-brand-chip">
                      {i.logo}
                      {i.label}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
