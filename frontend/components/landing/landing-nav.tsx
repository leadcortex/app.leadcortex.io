// frontend/components/landing/landing-nav.tsx

import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { SiteLink, routes } from "./landing-link";

const links: [string, string][] = [
  ["Produit", routes.product],
  ["Comment ça marche", "#how"],
  ["Tarifs", "#pricing"],
  ["FAQ", "#faq"],
];

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className={`lc-header ${scrolled ? "is-scrolled" : ""}`}>
      <nav aria-label="Navigation principale" className="lc-nav">
        <BrandLogo />
        <ul className="lc-nav-links">
          {links.map(([label, to]) => (
            <li key={label}>
              <SiteLink to={to} className="lc-nav-link">
                {label}
              </SiteLink>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-4">
          <SiteLink to={routes.login} className="lc-nav-link lc-nav-login">
            Connexion
          </SiteLink>
          <SiteLink to={routes.signup} className="lc-button lc-button-dark lc-button-sm">
            Essayer gratuitement
          </SiteLink>
        </div>
      </nav>
    </header>
  );
}
