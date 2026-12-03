// frontend/components/landing/landing-nav.tsx

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "./landing-button";
import { SiteLink, routes } from "./landing-link";

export function LandingNav() {
  return (
    <header className="lc-header">
      <nav aria-label="Navigation principale" className="lc-nav">
        <BrandLogo />
        <div className="lc-nav-actions">
          <Button asChild variant="lcDark" className="lc-nav-try">
            <SiteLink to={routes.signup}>Essayer gratuitement</SiteLink>
          </Button>
        </div>
      </nav>
    </header>
  );
}
