// frontend/routes/app/settings/billing.tsx

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useSettings } from "@/components/settings/settings-context";

// Adresse de retour de Stripe (paiement et portail) : ouvre les réglages sur la facturation.
export const Route = createFileRoute("/app/settings/billing")({
  component: BillingRedirect,
});

function BillingRedirect() {
  const { openSettings } = useSettings();
  const navigate = useNavigate();

  useEffect(() => {
    openSettings("billing");
    navigate({ to: "/app", replace: true });
  }, [openSettings, navigate]);

  return null;
}
