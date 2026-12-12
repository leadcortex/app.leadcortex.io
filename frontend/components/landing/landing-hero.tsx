// frontend/components/landing/landing-hero.tsx

import { motion, useScroll, useSpring, useTransform } from "framer-motion";
import { SiteLink, routes } from "./landing-link";
import { SeaCurves } from "./landing-curves";
import { ProductScreen } from "./landing-product";

export function LandingHero() {
  // Toujours incliné en haut de page, se redresse sur les 600 premiers pixels de défilement.
  // Lié au scroll de l'utilisateur, donc gardé même avec « moins d'animations ».
  const { scrollY } = useScroll();
  const progress = useSpring(useTransform(scrollY, [0, 600], [0, 1], { clamp: true }), {
    stiffness: 120,
    damping: 30,
  });
  const rotateX = useTransform(progress, [0, 1], [22, 0]);
  const scale = useTransform(progress, [0, 1], [0.92, 1]);
  return (
    <section id="top" className="lc-hero">
      <SeaCurves side="left" />
      <div className="lc-hero-copy">
        <h1>
          Une phrase suffit pour trouver <br />
          <em>vos prochains clients.</em>
        </h1>
        <p className="lc-hero-lead">
          Sonavit trouve les entreprises, remplit leurs fiches et prépare le premier message.
        </p>
        <div className="lc-cta-row">
          <SiteLink to={routes.signup} className="lc-button lc-button-dark">
            Essayer gratuitement
          </SiteLink>
          <SiteLink to={routes.product} className="lc-button lc-button-light">
            Voir le produit
          </SiteLink>
        </div>
        <p className="text-[13px] text-muted-foreground">Essai gratuit · Sans carte bancaire</p>
      </div>
      <div className="lc-hero-frame">
        <motion.div
          style={{ rotateX, scale, transformOrigin: "50% 0%" }}
          className="will-change-transform"
        >
          <ProductScreen />
        </motion.div>
      </div>
    </section>
  );
}
