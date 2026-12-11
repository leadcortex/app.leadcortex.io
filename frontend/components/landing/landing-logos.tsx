// frontend/components/landing/landing-logos.tsx
// Deux bandeaux qui défilent : les concurrents, puis les outils branchés.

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

const competitors: Item[] = [
  { label: "Apollo", logo: <ApolloLogo className="size-6" /> },
  { label: "Clay", logo: <ClayLogo className="size-6" /> },
  { label: "Lemlist", logo: <LemlistLogo className="size-6" /> },
  { label: "Hunter", logo: <HunterLogo className="size-6" /> },
];

const tools: Item[] = [
  { label: "Gmail", logo: <GmailLogo className="size-6" /> },
  { label: "Outlook", logo: <OutlookLogo className="size-6" /> },
  { label: "LinkedIn", logo: <Linkedin size={24} color="#0A66C2" /> },
  { label: "Claude", logo: <AnthropicLogo size={24} /> },
  { label: "ChatGPT", logo: <OpenAILogo size={24} /> },
  { label: "Gemini", logo: <GeminiLogo size={24} /> },
  { label: "Mistral", logo: <MistralLogo size={24} /> },
  { label: "DeepSeek", logo: <DeepSeekLogo size={24} /> },
];

function Band({ title, items }: { title: string; items: Item[] }) {
  // Assez de copies pour remplir les grands écrans avant la boucle.
  const row = [...items, ...items, ...items];
  return (
    <div className="lc-band">
      <p className="lc-band-title">{title}</p>
      <div className="lc-marquee" aria-label={items.map((i) => i.label).join(", ")}>
        <div className="lc-marquee-track">
          {[0, 1].map((copy) => (
            <ul key={copy} className="lc-marquee-group" aria-hidden={copy === 1}>
              {row.map((i, n) => (
                <li key={`${i.label}-${n}`} className="lc-brand-chip">
                  {i.logo}
                  {i.label}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LandingLogos() {
  return (
    <section aria-label="Concurrents et outils compatibles">
      <Band title="L'alternative à" items={competitors} />
      <Band title="Se branche à vos outils" items={tools} />
    </section>
  );
}
