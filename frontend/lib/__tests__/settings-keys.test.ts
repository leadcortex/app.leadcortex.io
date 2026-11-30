import { describe, expect, it } from "vitest";

import { isSyncedSettingKey } from "@server/settings/settings-keys";

describe("isSyncedSettingKey", () => {
  it("autorise les préférences connues et les réglages lc.settings.*", () => {
    expect(isSyncedSettingKey("leadcortex:theme")).toBe(true);
    expect(isSyncedSettingKey("leadcortex_model_config")).toBe(true);
    expect(isSyncedSettingKey("lc.settings.general")).toBe(true);
    expect(isSyncedSettingKey("lc.settings.onboarding-profile")).toBe(true);
  });

  it("refuse les secrets, les données CRM et les clés inconnues", () => {
    expect(isSyncedSettingKey("leadcortex_api_keys")).toBe(false);
    expect(isSyncedSettingKey("leadcortex-state-v1")).toBe(false);
    expect(isSyncedSettingKey("lc.prefs.owner")).toBe(false);
    expect(isSyncedSettingKey("lc.settings.")).toBe(false);
    expect(isSyncedSettingKey("lc.settings.../x")).toBe(false);
    expect(isSyncedSettingKey("lc.settings.UPPER")).toBe(false);
  });
});
