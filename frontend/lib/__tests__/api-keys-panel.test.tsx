// frontend/lib/__tests__/api-keys-panel.test.tsx
// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiKeysPanel } from "@/components/settings/panels/ApiKeysPanel";

const mocks = vi.hoisted(() => ({
  listApiKeys: vi.fn(),
  saveApiKey: vi.fn(),
  deleteApiKey: vi.fn(),
}));
vi.mock("@server/onboarding/onboarding.functions", () => mocks);

const SECRET = "sk-ant-api03-NE-DOIT-JAMAIS-RESTER-9876";

describe("panneau des clés API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
  });
  afterEach(cleanup);

  const show = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiKeysPanel onBack={() => {}} />
      </QueryClientProvider>,
    );

  it("affiche les clés du serveur, par leurs 4 derniers caractères", async () => {
    mocks.listApiKeys.mockResolvedValue([{ provider: "Groq", last4: "4321" }]);
    show();
    expect(await screen.findByText("•••• 4321")).toBeTruthy();
    expect(window.localStorage.length).toBe(0);
  });

  it("ajoute une clé sur le serveur sans rien écrire dans le navigateur", async () => {
    mocks.listApiKeys.mockResolvedValue([]);
    mocks.saveApiKey.mockResolvedValue({ keys: [{ provider: "Anthropic", last4: "9876" }] });
    const written = vi.spyOn(Storage.prototype, "setItem");
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Ajouter ma première clé/ }));
    fireEvent.change(screen.getByPlaceholderText("sk-ant-…"), { target: { value: SECRET } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la clé" }));
    await waitFor(() => expect(screen.getByText("•••• 9876")).toBeTruthy());
    expect(mocks.saveApiKey).toHaveBeenCalledWith({
      data: { provider: "Anthropic", apiKey: SECRET },
    });
    expect(JSON.stringify(written.mock.calls)).not.toContain(SECRET);
    expect(document.body.innerHTML).not.toContain(SECRET);
    written.mockRestore();
  });
});
