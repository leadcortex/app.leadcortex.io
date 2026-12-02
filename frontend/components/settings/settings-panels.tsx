// frontend/components/settings/settings-panels.tsx
//
// Panneaux gardés pour le MVP. Les autres (Affichage, Notifications, Mémoire,
// Réfléchir, Temps et concision, Compétences, Connecteurs, Plugins) sont rangés
// dans mis-de-cote/frontend/components/settings/ (voir mis-de-cote/README.md).

import type { SettingsSection } from "./settings-context";
import { BillingPanel } from "./billing-panel";
import { GeneralPanel } from "./panels/GeneralPanel";
import { AccountPanel } from "./panels/AccountPanel";
import { SecurityPanel } from "./panels/SecurityPanel";
import { IntegrationsPanel } from "./panels/IntegrationsPanel";
import { CapabilitiesPanel } from "./panels/CapabilitiesPanel";

export function SettingsPanel({ section }: { section: SettingsSection }) {
  switch (section) {
    case "account":
      return <AccountPanel />;
    case "billing":
      return <BillingPanel />;
    case "general":
      return <GeneralPanel />;
    case "security":
      return <SecurityPanel />;
    case "integrations":
      return <IntegrationsPanel />;
    case "capabilities":
      return <CapabilitiesPanel />;
    default:
      return null;
  }
}
