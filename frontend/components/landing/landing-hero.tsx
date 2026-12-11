// frontend/components/landing/landing-hero.tsx

import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "./landing-icons";
import { SiteLink, routes } from "./landing-link";
import { SeaCurves } from "./landing-curves";
import { ProductScreen } from "./landing-product";

export function LandingHero() {
  const frame = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  // L'écran est incliné au chargement et se met à plat quand on descend.
  const { scrollYProgress } = useScroll({ target: frame, offset: ["start end", "start 0.2"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [24, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.9, 1]);
  return (
    <section id="top" className="lc-hero">
      <SeaCurves side="left" />
      <div className="lc-hero-copy">
        <p className="lc-pill">Prospection B2B · entreprises françaises</p>
        <h1>
          Une phrase suffit pour trouver <br />
          <em>vos prochains clients.</em>
        </h1>
        <p className="lc-hero-lead">
          Décrivez votre client idéal comme à un collègue. Sonavit trouve les entreprises qui
          correspondent, complète leurs fiches avec le registre public et prépare un premier
          message. Vous relisez, vous envoyez.
        </p>
        <div className="lc-cta-row">
          <SiteLink to={routes.signup} className="lc-button lc-button-dark">
            Essayer gratuitement
            <ArrowRight size={16} />
          </SiteLink>
          <SiteLink to={routes.product} className="lc-button lc-button-light">
            Voir le produit
          </SiteLink>
        </div>
        <p className="text-[13px] text-muted-foreground">Essai gratuit · Sans carte bancaire</p>
      </div>
      <div ref={frame} className="lc-hero-frame">
        <motion.div
          style={reduce ? undefined : { rotateX, scale, transformOrigin: "50% 0%" }}
          className="will-change-transform"
        >
          <ProductScreen />
        </motion.div>
      </div>
    </section>
  );
}
