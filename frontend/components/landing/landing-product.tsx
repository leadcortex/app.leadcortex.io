// frontend/components/landing/landing-product.tsx
// Fenêtre à onglets de l'accueil, comme l'ancienne : un onglet par page de l'app, qui défilent seuls.

import { useEffect, useState } from "react";
import type * as React from "react";
import { Logo, companies } from "./landing-faces";

export function SignalTag({ children }: { children: string }) {
  return <span className="lc-signal">{children}</span>;
}

const menu = [
  ["Prospecter", ["Dashboard", "Prospects", "Entreprises", "Enrichissement"]],
  ["Engager", ["Séquences", "Emails"]],
] as const;

function Title({ children }: { children: string }) {
  return <p className="font-display text-[32px] italic leading-none">{children}</p>;
}

// Séquences et Enrichissement : représentation approchée, en attendant les vraies pages.
function Sequences() {
  const steps = [
    ["Jour 1", "E-mail", "Premier message", "62 % ouverts"],
    ["Jour 3", "LinkedIn", "Demande de connexion", "41 % acceptées"],
    ["Jour 6", "E-mail", "Relance courte", "18 % de réponses"],
  ];
  return (
    <>
      <Title>Industrie, ingénieurs.</Title>
      <p className="text-sm text-muted-foreground">128 prospects · 3 étapes · en cours</p>
      <div className="flex flex-col gap-3">
        {steps.map(([day, channel, label, stat]) => (
          <div key={day} className="lc-box flex items-center gap-4 px-5 py-4">
            <span className="w-14 shrink-0 text-xs font-medium text-primary">{day}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">{channel}</span>
            </span>
            <span className="lc-hide-sm text-sm tabular-nums">{stat}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function Enrichment() {
  const c = companies[2];
  const fields = [
    ["Effectif", "10 000 salariés et plus"],
    ["Secteur", "Pneumatiques"],
    ["Forme", "SCA"],
    ["Création", "1889"],
    ["Siège", "Clermont-Ferrand"],
  ];
  return (
    <>
      <Title>Fiches complétées.</Title>
      <div className="lc-box flex flex-col gap-4 p-5">
        <span className="flex items-center gap-3">
          <Logo c={c} size={40} />
          <span>
            <span className="block text-lg font-semibold leading-tight">{c.name}</span>
            <span className="block text-xs text-muted-foreground">
              {c.sector} · {c.city}
            </span>
          </span>
        </span>
        <dl className="flex flex-col">
          {fields.map(([k, v]) => (
            <div key={k} className="flex gap-4 border-t border-border py-2 text-sm">
              <dt className="w-24 shrink-0 text-muted-foreground">{k}</dt>
              <dd className="flex-1">{v}</dd>
              <dd className="lc-hide-sm text-xs text-[color:var(--success)]">Complété</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}

// Vraies captures de l'app (compte démo local : /api/dev-login?compte=demo). Séquences et
// Enrichissement en code tant que ces pages ne sont pas finies ; Emails attend une boîte Gmail connectée.
const shot = (name: string) => `/images/site/accueil/app-${name}.jpg`;

const tabs: { label: string; img?: string; Screen?: () => React.ReactNode }[] = [
  { label: "Dashboard", img: shot("dashboard") },
  { label: "Prospects", img: shot("prospects") },
  { label: "Entreprises", img: shot("entreprises") },
  { label: "Séquences", Screen: Sequences },
  { label: "Enrichissement", Screen: Enrichment },
];

function CodeScreen({ label, Screen }: { label: string; Screen: () => React.ReactNode }) {
  return (
    <div className="lc-app-body" aria-hidden="true">
      <aside className="lc-app-menu">
        {menu.map(([title, items]) => (
          <div key={title} className="flex flex-col gap-1">
            <span className="px-3 pb-1 text-xs text-muted-foreground">{title}</span>
            {items.map((item) => (
              <span
                key={item}
                className={`rounded-[6px] px-3 py-2 text-sm ${item === label ? "bg-accent font-medium text-primary" : ""}`}
              >
                {item}
              </span>
            ))}
          </div>
        ))}
      </aside>
      <div className="lc-app-main">
        <Screen />
      </div>
    </div>
  );
}

export function ProductScreen() {
  const [t, setT] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setT((v) => (v + 1) % tabs.length);
    }, 3500);
    return () => window.clearInterval(id);
  }, [paused]);
  const active = tabs[t];
  return (
    <div
      className="lc-browser"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
    >
      <div className="lc-browser-header">
        <span className="lc-window-dots" aria-hidden="true">
          <span className="lc-dot bg-[#ff5f57]" />
          <span className="lc-dot bg-[#febc2e]" />
          <span className="lc-dot bg-[#28c840]" />
        </span>
        <div className="lc-browser-tabs" role="tablist" aria-label="Pages de Sonavit">
          {tabs.map((x, i) => (
            <button
              key={x.label}
              type="button"
              role="tab"
              id={`product-tab-${i}`}
              aria-selected={t === i}
              aria-controls="product-panel"
              tabIndex={t === i ? 0 : -1}
              className={`lc-browser-tab ${t === i ? "active" : ""}`}
              onClick={() => {
                setT(i);
                setPaused(true);
              }}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <div
        id="product-panel"
        role="tabpanel"
        aria-labelledby={`product-tab-${t}`}
        className="lc-product-panel"
      >
        <div key={t} className="lc-app-fade h-full">
          {active.img ? (
            <img
              src={active.img}
              alt={`Page ${active.label} de Sonavit`}
              width="1440"
              height="900"
              className="lc-tab-image"
            />
          ) : (
            active.Screen && <CodeScreen label={active.label} Screen={active.Screen} />
          )}
        </div>
      </div>
    </div>
  );
}
