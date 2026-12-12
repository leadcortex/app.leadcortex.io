// frontend/components/landing/landing-footer.tsx

import { CookiePreferencesButton } from "@/components/consent/cookie-preferences-button";
import { BrandLogo } from "@/components/brand/brand-logo";
import { SiteLink, routes } from "./landing-link";

const footerCols: { title: string; links: [string, string][] }[] = [
  {
    title: "Produit",
    links: [
      ["Produit", routes.product],
      ["Tarifs", routes.pricing],
      ["Manifeste", routes.manifest],
      ["Documentation", routes.docs],
      ["Sécurité", routes.security],
      ["Support", routes.support],
      ["Connexion", routes.login],
    ],
  },
  {
    title: "Légal",
    links: [
      ["Mentions légales", routes.legalNotice],
      ["CGU/CGV", routes.legalTerms],
      ["Politique de confidentialité", routes.legalPrivacy],
      ["Gestion des cookies", routes.legalCookies],
    ],
  },
];

export function LandingFooter() {
  return (
    <footer>
      <div className="border-t border-border/60 bg-surface/40">
        <div className="mx-auto max-w-7xl px-6 py-16">
          <div className="grid gap-12 sm:grid-cols-2 md:grid-cols-4">
            <div className="space-y-4 sm:col-span-2">
              <BrandLogo />
              <p className="max-w-[28ch] text-sm text-muted-foreground">
                Agents IA de prospection B2B.
              </p>
            </div>
            {footerCols.map((col) => (
              <div key={col.title} className="space-y-4">
                <h4 className="text-sm font-medium text-muted-foreground">{col.title}</h4>
                <ul className="space-y-2">
                  {col.links.map(([label, to]) => (
                    <li key={label}>
                      <SiteLink
                        to={to}
                        className="text-sm text-foreground/80 transition-colors hover:text-foreground"
                      >
                        {label}
                      </SiteLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-16 flex flex-col gap-4 border-t border-border/60 pt-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>© 2026 Sonavit. Tous droits réservés.</span>
              <CookiePreferencesButton className="underline underline-offset-2 transition-colors hover:text-foreground" />
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Édité par Sonavit.</span>
              <a
                href="mailto:contact@sonavit.com"
                className="text-foreground/80 underline underline-offset-2 transition-colors hover:text-foreground"
              >
                contact@sonavit.com
              </a>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
