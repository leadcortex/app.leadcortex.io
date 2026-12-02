// frontend/routes/app/academy/route.tsx

import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AcademyProvider } from "@academy/components/academy/academy-shell";
import "@academy/components/academy/academy.css";
import { FeatureNotReady } from "@/components/common/feature-not-ready";
import { FEATURES } from "@/lib/core/feature-flags";

export const Route = createFileRoute("/app/academy")({
  head: () => ({
    meta: [
      { title: "Académie — Lead Cortex" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AcademyLayout,
});

function AcademyLayout() {
  // Fonctionnalité en pause : le code reste en place, voir feature-flags.ts.
  if (!FEATURES.academy) return <FeatureNotReady feature="Académie" />;
  return (
    <AcademyProvider>
      <div className="academy-scope">
        <Outlet />
      </div>
    </AcademyProvider>
  );
}
