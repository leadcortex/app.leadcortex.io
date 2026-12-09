// frontend/components/onboarding/empty-dashboard.tsx

import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { FileText } from "@/components/icons";

import { useCurrentUser } from "@/hooks/use-current-user";
import { ONBOARDING_STEPS } from "@/lib/onboarding";

const STEP_COUNT_LABEL: Record<number, string> = { 2: "Deux", 3: "Trois", 4: "Quatre" };
import { PageHeader } from "@/components/common/ui-primitives";
import { Button } from "@/components/ui/button";
import { StepCard } from "./step-card";
import { WelcomeVideo } from "./welcome-video";

function BandAction({
  icon: Icon,
  label,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      <Icon className="text-muted-foreground" strokeWidth={1.7} />
      {label}
    </Button>
  );
}

export function EmptyDashboard() {
  const navigate = useNavigate();
  const { firstName } = useCurrentUser();
  const goImportCsv = () => {
    toast.info("Import CSV disponible depuis la page Prospects", {
      description: "Bouton « Importer » en haut de la liste.",
    });
    navigate({ to: "/app/people" });
  };

  return (
    <div className="@container mx-auto w-full min-w-0 max-w-[1180px] pb-12">
      <PageHeader
        eyebrow="Bienvenue"
        title={`Bonjour, ${firstName}.`}
        description={`${STEP_COUNT_LABEL[ONBOARDING_STEPS.length] ?? ONBOARDING_STEPS.length} étapes pour lancer votre prospection.`}
      />

      <WelcomeVideo />

      <section aria-label="Étapes du démarrage" className="grid gap-4 @3xl:grid-cols-2">
        {ONBOARDING_STEPS.map((step, i) => (
          <StepCard key={step.id} step={step} index={i + 1} featured={i === 0} />
        ))}
      </section>

      <section
        aria-label="Accès rapides"
        className="mt-12 flex flex-col gap-4 border-t border-border/60 pt-6 @3xl:flex-row @3xl:items-center @3xl:justify-between"
      >
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Déjà des données ?</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Importez vos contacts depuis un fichier CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BandAction icon={FileText} label="Importer un CSV" onClick={goImportCsv} />
        </div>
      </section>
    </div>
  );
}
