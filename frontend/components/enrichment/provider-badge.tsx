// frontend/components/enrichment/provider-badge.tsx

import type { ComponentType } from "react";
import { ApolloLogo, HunterLogo } from "@/components/marketing/pricing-logos";
import { providerBrand } from "@/lib/enrichment/mock";
import { cn } from "@/lib/core/utils";

// Vrais logos quand le projet les a (page d'accueil), sinon une pastille à l'initiale.
const LOGOS: Record<string, ComponentType<{ className?: string }>> = {
  apollo: ApolloLogo,
  hunter: HunterLogo,
};

export function ProviderBadge({
  slug,
  size = 32,
  className,
  ring = true,
}: {
  slug: string;
  size?: number;
  className?: string;
  ring?: boolean;
}) {
  const Logo = LOGOS[slug];
  if (Logo) {
    return (
      <span
        className={cn(
          "grid shrink-0 place-items-center overflow-hidden rounded-lg bg-background",
          ring && "ring-1 ring-inset ring-border",
          className,
        )}
        style={{ width: size, height: size, padding: slug === "hunter" ? size * 0.12 : 0 }}
        aria-hidden
      >
        <Logo className="size-full" />
      </span>
    );
  }

  const { color, initial } = providerBrand(slug);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-lg font-semibold text-white",
        ring && "ring-1 ring-inset ring-black/10",
        className,
      )}
      style={{
        width: size,
        height: size,
        background: color,
        fontSize: Math.max(10, Math.round(size * 0.42)),
      }}
      aria-hidden
    >
      {initial}
    </span>
  );
}
