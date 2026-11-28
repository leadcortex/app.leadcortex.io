// frontend/lib/__tests__/onboarding-save.test.tsx
// @vitest-environment jsdom

import { type ComponentType, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as AppRoute } from "@/routes/app";
import { Route as OnboardingRoute } from "@/routes/onboarding";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  requireWorkspaceUser: vi.fn(),
  requireOnboardedUser: vi.fn(),
  getOnboarding: vi.fn(),
  saveOnboarding: vi.fn(),
}));

vi.mock("@server/auth/auth.functions", () => ({
  requireWorkspaceUser: mocks.requireWorkspaceUser,
  requireOnboardedUser: mocks.requireOnboardedUser,
}));
vi.mock("@server/onboarding/onboarding.functions", () => ({
  getOnboarding: mocks.getOnboarding,
  saveOnboarding: mocks.saveOnboarding,
}));
vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/brand/brand-logo", () => ({ BrandLogo: () => <span /> }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => mocks.navigate,
}));

const profile = {
  role: "Agence",
  icp: "Dirigeants de PME",
  channel: "Email",
  sector: "Finance",
  goal: "10-50",
  tone: "Direct",
  value: "Réponses plus rapides",
  objections: null,
};
const empty = { profile: null, done: false, keys: [] };
const FAILED = "L’enregistrement a échoué. Vos réponses sont conservées, réessayez.";

function show(state: unknown) {
  vi.spyOn(OnboardingRoute, "useLoaderData").mockReturnValue(state as never);
  const Page = OnboardingRoute.options.component as ComponentType;
  return render(<Page />);
}

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const next = (times: number) => {
  for (let i = 0; i < times; i += 1) click("Continuer");
};
const keyField = (provider: string) =>
  screen.getByLabelText(`Clé API ${provider}`) as HTMLInputElement;
const type = (element: Element, value: string) => fireEvent.change(element, { target: { value } });
const sent = () => mocks.saveOnboarding.mock.calls[0]![0].data;

function skipAll() {
  click("Passer le questionnaire");
  click("Passer quand même");
  click("Aller au workspace sans clé");
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.saveOnboarding.mockResolvedValue({ profile, done: true, keys: [] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("redirections", () => {
  it("/app exige un utilisateur dont le questionnaire est réglé", async () => {
    await (AppRoute.options.beforeLoad as () => unknown)();
    expect(mocks.requireOnboardedUser).toHaveBeenCalledTimes(1);
    expect(mocks.requireWorkspaceUser).not.toHaveBeenCalled();
  });

  it("/onboarding exige seulement la session et charge les réponses", async () => {
    await (OnboardingRoute.options.beforeLoad as () => unknown)();
    await (OnboardingRoute.options.loader as () => unknown)();
    expect(mocks.requireWorkspaceUser).toHaveBeenCalledTimes(1);
    expect(mocks.requireOnboardedUser).not.toHaveBeenCalled();
    expect(mocks.getOnboarding).toHaveBeenCalledTimes(1);
  });
});

describe("questionnaire enregistré", () => {
  it("préremplit les réponses et indique la clé enregistrée sans la reprendre", async () => {
    show({ profile, done: true, keys: [{ provider: "Mistral AI", last4: "9f3a" }] });
    next(1);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Dirigeants de PME");
    next(7);
    expect(keyField("Mistral AI").value).toBe("");
    expect(keyField("Mistral AI").placeholder).toBe("•••• 9f3a (enregistrée)");
    expect(keyField("OpenAI").placeholder).toBe("sk-...");
  });

  it("une clé courte enregistrée s'affiche sans aucun chiffre", () => {
    show({ profile, done: true, keys: [{ provider: "Mistral AI", last4: "" }] });
    next(8);
    expect(keyField("Mistral AI").placeholder).toBe("•••• (enregistrée)");
  });

  it("« passer » enregistre les clés valides déjà saisies, pas les autres", async () => {
    show({ profile, done: false, keys: [] });
    next(8);
    type(keyField("OpenAI"), "  sk-test-12345678  ");
    type(keyField("Anthropic"), "sk 1234 clé");
    skipAll();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app" }));
    expect(sent().apiKeys).toEqual({ OpenAI: "sk-test-12345678" });
    expect(sent().outcome).toBe("skipped");
  });

  it("enregistre « completed » avant d'ouvrir /app, sans les champs de clé vides", async () => {
    show({ profile, done: false, keys: [] });
    next(8);
    type(keyField("OpenAI"), "  sk-test-12345678  ");
    type(keyField("Anthropic"), "   ");
    next(1);
    click("Ouvrir le workspace");
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app" }));
    expect(sent()).toEqual({
      answers: { ...profile, objections: null },
      apiKeys: { OpenAI: "sk-test-12345678" },
      outcome: "completed",
    });
  });

  it("deux clics sur le dernier bouton ne font qu'un enregistrement", async () => {
    mocks.saveOnboarding.mockReturnValue(new Promise(() => {}));
    show({ profile, done: false, keys: [] });
    next(9);
    const open = button("Ouvrir le workspace");
    fireEvent.click(open);
    fireEvent.click(open);
    expect(mocks.saveOnboarding).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("garde les réponses et le dit quand l'enregistrement échoue, puis réessaie", async () => {
    mocks.saveOnboarding.mockRejectedValueOnce(new Error("L'enregistrement a échoué."));
    show({ profile, done: false, keys: [] });
    next(9);
    click("Ouvrir le workspace");
    expect((await screen.findByRole("alert")).textContent).toBe(FAILED);
    expect(screen.getByText("Dirigeants de PME")).toBeTruthy();
    expect(mocks.navigate).not.toHaveBeenCalled();
    click("Ouvrir le workspace");
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app" }));
    expect(mocks.saveOnboarding).toHaveBeenCalledTimes(2);
  });

  it("« passer » enregistre « skipped » sans vider ni envoyer de clé", async () => {
    show(empty);
    click("Founder solo");
    next(1);
    type(screen.getByRole("textbox"), "Des CTO");
    skipAll();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app" }));
    expect(sent()).toEqual({
      answers: { role: "Founder solo", icp: "Des CTO" },
      outcome: "skipped",
    });
  });

  it("un échec en passant affiche le message et reste sur le questionnaire", async () => {
    mocks.saveOnboarding.mockRejectedValue(new Error("panne"));
    show(empty);
    click("Agence");
    skipAll();
    expect((await screen.findByRole("alert")).textContent).toBe(FAILED);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("refuse une clé mal formée avec un message, sans rien envoyer", () => {
    show({ profile, done: false, keys: [] });
    next(8);
    type(keyField("OpenAI"), "sk 1234 clé");
    next(1);
    expect(screen.getByRole("alert").textContent).toBe(
      "La clé OpenAI n’est pas valide : 8 à 512 caractères, sans espace ni accent.",
    );
    expect(keyField("OpenAI").value).toBe("sk 1234 clé");
    expect(mocks.saveOnboarding).not.toHaveBeenCalled();
    type(keyField("OpenAI"), "sk-12345678");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("borne la saisie aux longueurs acceptées par le serveur", () => {
    show({ profile, done: false, keys: [] });
    next(1);
    expect(screen.getByRole("textbox").getAttribute("maxlength")).toBe("2000");
  });
});
