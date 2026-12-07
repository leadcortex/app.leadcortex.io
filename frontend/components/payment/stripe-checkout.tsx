// frontend/components/payment/stripe-checkout.tsx
// Paiement Stripe : n'apparaît que si le serveur a une clé Stripe.
// Sans clé, la page garde son parcours simulé.

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Loader2 } from "@/components/icons";
import { PAYMENT_TERMS_HREF } from "@/components/payment/checkout/order-summary";
import { Button } from "@/components/ui/button";
import { getPlan, type PlanId } from "@/lib/data/pricing-strategy";
import { formatDateFr, type Cycle } from "@/lib/payment/order";

export type BillingStatus = {
  enabled: boolean;
  subscription: {
    planId: PlanId;
    cycle: Cycle;
    status: string;
    trialEnd: string | null;
    periodEnd: string | null;
  } | null;
  /** Fin d'un accès offert par l'admin, en cours ; null sinon. */
  complimentaryUntil?: string | null;
  /** Faux tant que le serveur n'a pas répondu. */
  loaded?: boolean;
};

export function useBillingStatus(): BillingStatus {
  const [status, setStatus] = useState<BillingStatus>({ enabled: false, subscription: null });
  useEffect(() => {
    fetch("/api/billing/status")
      .then((response) => (response.ok ? (response.json() as Promise<BillingStatus>) : null))
      .then((next) =>
        setStatus(
          next ? { ...next, loaded: true } : { enabled: false, subscription: null, loaded: true },
        ),
      )
      .catch(() => setStatus({ enabled: false, subscription: null, loaded: true }));
  }, []);
  return status;
}

const STATUS_LABEL: Record<string, string> = {
  trialing: "essai en cours",
  active: "actif",
  past_due: "paiement en retard",
  canceled: "résilié",
};

/** Accès offert : « sans fin » est stocké au 31/12/9999. */
export function ComplimentaryLine({ until }: { until: string }) {
  const end = new Date(until);
  return (
    <p role="status" className="rounded-xl border border-border px-4 py-3 text-sm">
      <span className="font-medium">Accès offert</span>
      {end.getUTCFullYear() < 9999 && (
        <span className="text-muted-foreground">{` jusqu'au ${formatDateFr(end)}`}</span>
      )}
    </p>
  );
}

export function SubscriptionLine({ subscription }: Pick<BillingStatus, "subscription">) {
  if (!subscription) return null;
  const { planId, cycle, status, trialEnd, periodEnd } = subscription;
  const end = status === "trialing" ? trialEnd : periodEnd;
  const ongoing = ["trialing", "active", "past_due"].includes(status);
  return (
    <div className="space-y-2">
      <p role="status" className="rounded-xl border border-border px-4 py-3 text-sm">
        <span className="font-medium">
          {getPlan(planId).name} {cycle === "annual" ? "annuel" : "mensuel"}
        </span>
        <span className="text-muted-foreground">
          {` · ${STATUS_LABEL[status] ?? "en attente"}`}
          {end && status !== "canceled" ? ` jusqu'au ${formatDateFr(new Date(end))}` : ""}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <PortalButton action="manage" label="Gérer le paiement" />
        {ongoing && <PortalButton action="cancel" label="Résilier l'abonnement" />}
      </div>
    </div>
  );
}

/** Portail client Stripe ; « cancel » ouvre directement la page de résiliation. */
function PortalButton({ action, label }: { action: "manage" | "cancel"; label: string }) {
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    try {
      const response = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json()) as { url?: string; error?: string };
      if (!body.url) throw new Error(body.error);
      window.location.assign(body.url);
    } catch (error) {
      setOpening(false);
      toast.error((error as Error).message || "Le portail de paiement ne s'ouvre pas.");
    }
  };
  return (
    <Button
      type="button"
      variant={action === "cancel" ? "ghost" : "outline"}
      disabled={opening}
      onClick={() => void open()}
    >
      {opening && <Loader2 className="size-4 animate-spin" />}
      {label}
    </Button>
  );
}

export function StripeCheckoutButton({
  planId,
  cycle,
  custom,
}: {
  planId: PlanId;
  cycle: Cycle;
  /** Le forfait sur mesure n'est pas encore vendu par Stripe. */
  custom: boolean;
}) {
  const [opening, setOpening] = useState(false);

  const open = async () => {
    setOpening(true);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, cycle }),
      });
      const body = (await response.json()) as { url?: string; error?: string };
      if (!body.url) throw new Error(body.error);
      window.location.assign(body.url);
    } catch (error) {
      setOpening(false);
      toast.error((error as Error).message || "La page de paiement ne s'ouvre pas.");
    }
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="lg"
        disabled={custom || opening}
        onClick={() => void open()}
        className="h-12 w-full text-[15px] font-semibold"
      >
        {opening && <Loader2 className="size-4 animate-spin" />}
        Payer avec Stripe
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {custom ? (
          "Le forfait sur mesure n'est pas encore proposé au paiement."
        ) : (
          <>
            En continuant, vous acceptez les{" "}
            <a href={PAYMENT_TERMS_HREF} target="_blank" className="underline">
              conditions de paiement
            </a>
            .
          </>
        )}
      </p>
    </div>
  );
}
