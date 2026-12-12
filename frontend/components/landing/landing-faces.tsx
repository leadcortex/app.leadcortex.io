// frontend/components/landing/landing-faces.tsx
// Entreprises réelles affichées avec leur logo dans l'onglet Enrichissement (en code).

import { CompanyAvatar } from "@/components/company-logo";

export type Company = {
  name: string;
  domain: string;
  city: string;
  size: string;
  sector: string;
  signal: string;
};

export function Logo({ c, size = 28 }: { c: Company; size?: number }) {
  // Logo en 128 px : les tailles plus petites du service renvoient parfois un globe.
  const logoUrl = `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&nfrd=1&size=128&url=${encodeURIComponent(`https://${c.domain}`)}`;
  return <CompanyAvatar name={c.name} domain={c.domain} logoUrl={logoUrl} size={size} />;
}

export const companies: Company[] = [
  {
    name: "Schneider Electric",
    domain: "se.com",
    city: "Rueil-Malmaison",
    size: "10 000 et plus",
    sector: "Équipements électriques",
    signal: "Recrute 12 ingénieurs",
  },
  {
    name: "Safran",
    domain: "safran.com",
    city: "Paris",
    size: "10 000 et plus",
    sector: "Aéronautique",
    signal: "Nouveau directeur technique",
  },
  {
    name: "Michelin",
    domain: "michelin.fr",
    city: "Clermont-Ferrand",
    size: "10 000 et plus",
    sector: "Pneumatiques",
    signal: "Brevet déposé",
  },
  {
    name: "Legrand",
    domain: "legrand.fr",
    city: "Limoges",
    size: "10 000 et plus",
    sector: "Matériel électrique",
    signal: "Nouveau site de production",
  },
  {
    name: "Renault Group",
    domain: "renaultgroup.com",
    city: "Boulogne-Billancourt",
    size: "10 000 et plus",
    sector: "Automobile",
    signal: "Digitalisation du SI",
  },
];
