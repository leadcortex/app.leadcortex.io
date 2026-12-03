// frontend/lib/__tests__/notifications-panel.test.tsx

import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const device = vi.hoisted(() => ({ mobile: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => device.mobile }));

import { NotificationsPanel } from "@/components/settings/panels/NotificationsPanel";

describe("NotificationsPanel : chaque format n'a que ses réglages", () => {
  it("ordinateur : les quatre coins, rien du téléphone", () => {
    device.mobile = false;
    const html = renderToStaticMarkup(<NotificationsPanel />);
    expect(html).toContain("En haut à gauche");
    expect(html).not.toContain("Au-dessus de la nav");
    expect(html).not.toContain("Taille des notifications");
  });

  it("téléphone : haut ou bas et la taille, rien de l'ordinateur", () => {
    device.mobile = true;
    const html = renderToStaticMarkup(<NotificationsPanel />);
    expect(html).toContain("Au-dessus de la nav");
    expect(html).toContain("Taille des notifications");
    expect(html).not.toContain("En haut à gauche");
  });
});
