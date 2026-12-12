// frontend/components/landing/landing-how.tsx

import type * as React from "react";
import { Building, FileSearch, MailCheck, MessageSquare, type Icon } from "@/components/icons";
import { SeaCurves } from "./landing-curves";
import { SignalTag } from "./landing-product";

function Search() {
  return (
    <div className="lc-panel">
      <span className="text-[13px] font-medium text-muted-foreground">Qui cherchez-vous ?</span>
      <p className="text-lg leading-snug">
        Cabinets comptables à Nantes et Rennes, plus de 20 salariés
      </p>
      <div className="flex flex-wrap gap-2">
        {["Expertise comptable · 69.20Z", "Nantes, Rennes", "20 salariés et plus"].map((c) => (
          <span key={c} className="lc-chip">
            {c}
          </span>
        ))}
      </div>
      <p className="text-sm font-medium">
        <span className="text-primary">→</span> 86 cabinets trouvés
      </p>
    </div>
  );
}

function Record() {
  const rows: [string, React.ReactNode][] = [
    ["Effectif", "20 à 49 salariés"],
    ["Activité", "62.01Z · Programmation informatique"],
    ["Forme", "SAS"],
    ["Création", "2016"],
    ["Signal", <SignalTag key="s">Recrute un développeur</SignalTag>],
  ];
  return (
    <div className="lc-panel">
      <div className="flex items-center gap-3">
        <span className="lc-icon-tile">
          <Building size={20} />
        </span>
        <div>
          <p className="text-lg font-semibold leading-tight">Atelier Nuage</p>
          <p className="text-[13px] text-muted-foreground">Agence web · Lyon 3e</p>
        </div>
      </div>
      <dl className="divide-y divide-border border-t border-border">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center gap-4 py-2">
            <dt className="w-24 shrink-0 text-[13px] text-muted-foreground">{k}</dt>
            <dd className="text-sm">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">Source : registre public des entreprises</p>
    </div>
  );
}

function Message() {
  return (
    <div className="lc-panel">
      <div className="flex items-center justify-between gap-4">
        <span className="text-[13px] text-muted-foreground">
          À : Claire, directrice · Atelier Nuage
        </span>
        <span className="lc-chip">À relire</span>
      </div>
      <p className="text-sm font-medium">Objet : votre recrutement de développeur</p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Bonjour Claire,
        <br />
        J'ai vu que l'équipe d'Atelier Nuage cherche un développeur. Pendant que vous recrutez, on
        peut vous décharger des intégrations clients…
      </p>
      <div className="flex gap-2">
        <span className="lc-button lc-button-light lc-button-sm">Modifier</span>
        <span className="lc-button lc-button-dark lc-button-sm">Valider l'envoi</span>
      </div>
    </div>
  );
}

const steps: { title: string; text: string; icon: Icon; visual: React.ReactNode }[] = [
  {
    title: "Décrivez votre cible",
    text: "Une phrase, comme à un collègue. Sonavit en fait des filtres.",
    icon: MessageSquare,
    visual: <Search />,
  },
  {
    title: "Les fiches se remplissent",
    text: "Taille, activité et date de création viennent du registre public.",
    icon: FileSearch,
    visual: <Record />,
  },
  {
    title: "Vous relisez, vous envoyez",
    text: "L'IA écrit le premier message. Rien ne part sans votre accord.",
    icon: MailCheck,
    visual: <Message />,
  },
];

export function LandingHow() {
  return (
    <section id="how" className="lc-section relative overflow-hidden">
      <SeaCurves side="right" className="lc-sea-mid" />
      <div className="lc-container">
        <p className="lc-kicker">Comment ça marche</p>
        <h2>
          De la phrase <em>au premier message.</em>
        </h2>
        <ol className="mt-12 flex flex-col gap-6">
          {steps.map((s, i) => (
            <li key={s.title} className={`lc-step ${i % 2 ? "lc-step-reverse" : ""}`}>
              <div className="flex flex-col gap-4">
                <span className="flex items-center gap-3">
                  <span className="lc-icon-tile">
                    <s.icon size={20} />
                  </span>
                  <span className="text-sm font-medium text-primary">Étape {i + 1}</span>
                </span>
                <h3 className="text-[32px] leading-tight">{s.title}</h3>
                <p className="leading-relaxed text-muted-foreground">{s.text}</p>
              </div>
              <div className="lc-step-visual" aria-hidden="true">
                {s.visual}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
