// frontend/components/agent/agent-suggestions.tsx
// Accueil de l'agent : logo, trois demandes, puis les autres rangées par section.

import { useState } from "react";

import { BrandLogoMark } from "@/components/brand/brand-logo-mark";
import { ChevronDown } from "@/components/icons";
import { cn } from "@/lib/core/utils";
import { COMMAND_EXAMPLES } from "@shared/domain/agent-commands";

// Chaque demande ne mène qu'à des commandes que l'agent exécute vraiment. Les
// premières passent par le superviseur, sans modèle (testé dans agent-supervisor).
const TOP = COMMAND_EXAMPLES.slice(0, 3).map(([text]) => text);

const GROUPS: { title: string; items: string[] }[] = [
  { title: "Tableur et export", items: COMMAND_EXAMPLES.slice(3).map(([text]) => text) },
  {
    title: "Prospects",
    items: [
      "Trouve des cabinets de conseil à Nantes et crée les prospects",
      "Crée les prospects des entreprises à l'écran",
    ],
  },
  {
    title: "Entreprises",
    items: [
      "Trouve des industriels autour de Clermont-Ferrand et ajoute les entreprises",
      "Ajoute aux entreprises celles que j'ai cochées",
    ],
  },
  {
    title: "Carte",
    items: [
      "Trouve des agences web à Lyon",
      "Place sur la carte les hôtels d'Annecy",
      "Compare les agences web à Lyon et Grenoble",
    ],
  },
  {
    title: "Enrichissement",
    items: [
      "Relie les entreprises de mes prospects au registre",
      "Complète la ville de mes prospects depuis le registre",
    ],
  },
  {
    title: "Emails",
    items: [
      "Montre mes mails non lus",
      "Prépare un premier e-mail pour un directeur commercial",
      "Cherche les mails qui parlent de devis",
    ],
  },
];

function Suggestion({ text, onPick }: { text: string; onPick: (text: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPick(text)}
      className="w-full rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
    >
      {text}
    </button>
  );
}

export function AgentSuggestions({ onPick }: { onPick: (text: string) => void }) {
  const [more, setMore] = useState(false);
  return (
    <div className="mx-auto my-auto flex w-full max-w-md flex-col items-center gap-6 py-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <BrandLogoMark size={48} className="text-primary" />
        <h2 className="text-xl font-semibold">Que faut-il faire ?</h2>
      </div>
      <div className="flex w-full flex-col gap-2">
        {TOP.map((text) => (
          <Suggestion key={text} text={text} onPick={onPick} />
        ))}
      </div>
      <button
        type="button"
        aria-expanded={more}
        onClick={() => setMore((v) => !v)}
        className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
      >
        {more ? "Moins d'idées" : "Plus d'idées"}
        <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} />
      </button>
      {more && (
        <div className="w-full divide-y divide-border border-y border-border">
          {GROUPS.map((group) => (
            <details key={group.title} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm font-medium">
                {group.title}
                <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="flex flex-col gap-2 pb-3">
                {group.items.map((text) => (
                  <Suggestion key={text} text={text} onPick={onPick} />
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
