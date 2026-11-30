// frontend/components/settings/panels/ThinkingPanel.tsx

import { useUserSetting } from "@/lib/settings/user-setting";
import { Lightbulb } from "@/components/icons";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/core/utils";
import { PanelIntro, PanelGroup, SettingsCard, RowsCard, Row } from "./primitives";

const THINKING_DEFAULTS = { depth: "balanced", showSteps: true, extended: false };

export function ThinkingPanel() {
  const [settings, setSettings] = useUserSetting("thinking", THINKING_DEFAULTS);
  const { depth, showSteps, extended } = settings;
  const setDepth = (value: string) => setSettings((cur) => ({ ...cur, depth: value }));
  const setShowSteps = (value: boolean) => setSettings((cur) => ({ ...cur, showSteps: value }));
  const setExtended = (value: boolean) => setSettings((cur) => ({ ...cur, extended: value }));

  return (
    <div className="space-y-8">
      <PanelIntro
        icon={Lightbulb}
        title="Réfléchir"
        description="Contrôlez la profondeur d'analyse et la façon dont LeadCortex raisonne."
      />

      <PanelGroup label="Profondeur d'analyse">
        <SettingsCard description="Compromis entre vitesse et précision.">
          <div className="grid grid-cols-3 gap-2">
            {[
              { value: "fast", label: "Rapide", desc: "Réponses immédiates" },
              { value: "balanced", label: "Équilibré", desc: "Bon compromis" },
              { value: "deep", label: "Approfondi", desc: "Analyse complète" },
            ].map((opt) => {
              const active = depth === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDepth(opt.value)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/30 hover:bg-surface/50",
                  )}
                >
                  <p className="text-sm font-medium">{opt.label}</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </SettingsCard>
      </PanelGroup>

      <PanelGroup label="Options avancées">
        <RowsCard>
          <Row
            title="Afficher le raisonnement"
            description="Dérouler les étapes intermédiaires avant la réponse finale."
          >
            <Switch
              checked={showSteps}
              onCheckedChange={setShowSteps}
              aria-label="Afficher le raisonnement"
            />
          </Row>
          <Row
            title="Réflexion étendue"
            description="Allouer plus de temps de calcul pour les tâches complexes."
          >
            <Switch
              checked={extended}
              onCheckedChange={setExtended}
              aria-label="Réflexion étendue"
            />
          </Row>
        </RowsCard>
      </PanelGroup>
    </div>
  );
}
