// src/server/settings/settings-keys.ts
//
// Liste blanche des préférences enregistrées en base pour chaque utilisateur.
// Partagée par le serveur (validation) et le navigateur (synchronisation).
// Ce fichier ne doit rien importer de serveur.
//
// Ne mettre ici QUE des préférences : jamais de secret (les clés API ont leur
// propre table chiffrée) ni de donnée volumineuse.

/** Clés localStorage historiques de l'application, synchronisées telles quelles. */
export const SYNCED_LEGACY_KEYS = [
  // Apparence et disposition
  "leadcortex:theme",
  "lc.layout.sidebarSide",
  "lc.layout.mobileNavSide",
  "lc.layout.hideAcademyMobile",
  "leadcortex:app-sidebar-collapsed",
  // Notifications
  "lc.notifications.position",
  "lc.notifications.mobilePosition",
  "lc.notifications.size",
  // Assistant IA
  "leadcortex_model_config",
  "lc.assistant.docked",
  "lc.assistant.density",
  "lc.assistant.width",
  "lc.assistant.onboarding.v1",
  "lc.assistant.prompt-templates.v1",
  // Tableaux, colonnes et tableau de bord
  "leadcortex-companies-table-layout-v1",
  "leadcortex-companies-preferences-v2",
  "leadcortex-companies-preferences-v1",
  "leadcortex-people-table-layout-v1",
  "leadcortex-people-preferences-v3",
  "leadcortex-dashboard-preferences-v1",
  "leadcortex.dashboard.layout.v1",
  // Largeurs de panneaux
  "lc.emails.sidebarWidth",
  "lc.emails.listWidth",
  "lc.conv.listWidth",
] as const;

/** Préfixe des réglages des panneaux Paramètres (voir useUserSetting). */
export const SETTINGS_PREFIX = "lc.settings.";
const SETTINGS_KEY_PATTERN = /^lc\.settings\.[a-z0-9][a-z0-9-]{0,47}$/;

/** Taille maximale d'une valeur (texte localStorage brut). */
export const MAX_SETTING_VALUE_BYTES = 64 * 1024;
/** Nombre maximal de préférences par utilisateur. */
export const MAX_SETTINGS_PER_USER = 200;
export const MAX_SETTINGS_PER_SYNC = 60;

const LEGACY = new Set<string>(SYNCED_LEGACY_KEYS);

export function isSyncedSettingKey(key: string): boolean {
  return LEGACY.has(key) || SETTINGS_KEY_PATTERN.test(key);
}
