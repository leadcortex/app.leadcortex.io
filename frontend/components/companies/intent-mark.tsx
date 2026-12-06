// frontend/components/companies/intent-mark.tsx
// Intention d'achat : la flamme grandit avec l'intérêt (brûlant, chaud, tiède).
// Le glaçon (/icons/intention/glacon.svg) est réservé à un autre état, pas utilisé ici.

import { cn } from "@/lib/core/utils";

const FLAMMES: Record<string, string> = {
  hot: "/icons/intention/feu-brulant.svg",
  warm: "/icons/intention/feu-chaud.svg",
  cold: "/icons/intention/feu-tiede.svg",
};

export function IntentMark({
  intent,
  label,
  className,
}: {
  intent: string;
  label: string;
  className?: string;
}) {
  const src = FLAMMES[intent] ?? FLAMMES.cold;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        intent === "cold" && "text-muted-foreground",
        className,
      )}
    >
      <img src={src} alt="" className="h-4 w-auto shrink-0" />
      {label}
    </span>
  );
}
