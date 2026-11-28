// frontend/lib/__tests__/auth-screens.test.tsx
// @vitest-environment jsdom

import { StrictMode, type ComponentType, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as ForgotRoute } from "@/routes/forgot-password";
import { Route as LoginRoute } from "@/routes/login";
import { Route as OnboardingRoute } from "@/routes/onboarding";
import { Route as ResetRoute } from "@/routes/reset-password";
import { Route as SignupRoute } from "@/routes/signup";
import { Route as VerifyRoute } from "@/routes/verify-email";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  requireWorkspaceUser: vi.fn(),
  client: {
    signIn: { email: vi.fn(), social: vi.fn() },
    signUp: { email: vi.fn() },
    sendVerificationEmail: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

vi.mock("@/lib/auth/better-auth-client", () => ({ betterAuthClient: mocks.client }));
vi.mock("@server/auth/auth.functions", () => ({
  requireWorkspaceUser: mocks.requireWorkspaceUser,
}));
vi.mock("@server/onboarding/onboarding.functions", () => ({
  getOnboarding: vi.fn(),
  saveOnboarding: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
  useNavigate: () => mocks.navigate,
}));

const ok = { data: {}, error: null };
const GOOD = "Correct-Cheval-Pile-42";
const WRONG =
  "E-mail ou mot de passe incorrect. Si vous venez de vous inscrire, confirmez votre adresse avec l'e-mail reçu.";
const NEUTRAL = "Si un compte existe, un e-mail vient d'être envoyé.";

function show(route: { options: { component?: unknown } }, url = "/", strict = false) {
  window.history.replaceState(null, "", url);
  const Page = route.options.component as ComponentType;
  return render(
    strict ? (
      <StrictMode>
        <Page />
      </StrictMode>
    ) : (
      <Page />
    ),
  );
}

const field = (label: string) => screen.getByLabelText(label, { selector: "input" });
const fill = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));

function fillSignup(password = GOOD, confirm = password) {
  fill("Nom complet", "Ana Martin");
  fill("E-mail professionnel", " Ana@x.fr ");
  fill("Mot de passe", password);
  fill("Confirmer le mot de passe", confirm);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.sessionStorage.clear();
  mocks.client.signIn.email.mockResolvedValue(ok);
  mocks.client.signIn.social.mockResolvedValue(ok);
  mocks.client.signUp.email.mockResolvedValue(ok);
  mocks.client.sendVerificationEmail.mockResolvedValue(ok);
  mocks.client.requestPasswordReset.mockResolvedValue(ok);
  mocks.client.resetPassword.mockResolvedValue(ok);
});

afterEach(cleanup);

describe("/login et /signup", () => {
  it.each([
    ["/login", LoginRoute],
    ["/signup", SignupRoute],
  ])("%s ne propose que Google et l'e-mail", (url, route) => {
    const { container } = show(route, url);
    expect(button("Continuer avec Google")).toBeTruthy();
    expect(container.textContent).not.toMatch(/LinkedIn|Apple|Mode développement/);
    expect(container.querySelector('a[href^="/auth/"]')).toBeNull();
    expect(container.querySelector("form")?.getAttribute("method")).toBe("post");
  });

  it("envoie l'e-mail sans espaces puis ouvre /app", async () => {
    show(LoginRoute, "/login");
    fill("E-mail", " Ana@x.fr ");
    fill("Mot de passe", GOOD);
    click("Se connecter");
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({ href: "/app", reloadDocument: true }),
    );
    expect(mocks.client.signIn.email).toHaveBeenCalledWith({
      email: "Ana@x.fr",
      password: GOOD,
    });
  });

  it("un double clic ne fait qu'un appel de connexion", () => {
    mocks.client.signIn.email.mockReturnValue(new Promise(() => {}));
    const { container } = show(LoginRoute, "/login");
    fill("E-mail", "ana@x.fr");
    fill("Mot de passe", GOOD);
    const form = container.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(mocks.client.signIn.email).toHaveBeenCalledTimes(1);
  });

  it("affiche un refus en français", async () => {
    mocks.client.signIn.email.mockResolvedValue({
      data: null,
      error: { status: 401, code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid" },
    });
    show(LoginRoute, "/login");
    fill("E-mail", "ana@x.fr");
    fill("Mot de passe", GOOD);
    click("Se connecter");
    expect((await screen.findByRole("alert")).textContent).toBe(WRONG);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it.each(["state_not_found", "state_mismatch", "invalid_callback_request"])(
    "/login?error=%s s'explique en français",
    (code) => {
      show(LoginRoute, `/login?error=${code}&error_description=State%20not%20found`);
      const text = screen.getByRole("alert").textContent ?? "";
      expect(text).toBe("Connexion Google annulée ou échouée. Réessayez.");
    },
  );

  it("mène au mot de passe oublié", () => {
    show(LoginRoute, "/login");
    expect(screen.getByText("Mot de passe oublié ?").getAttribute("href")).toBe("/forgot-password");
  });

  it.each([
    ["/login?verified=1", "Adresse confirmée. Connectez-vous."],
    ["/login?reset=1", "Mot de passe modifié. Connectez-vous."],
  ])("%s annonce le résultat", (url, message) => {
    show(LoginRoute, url);
    expect(screen.getByRole("status").textContent).toBe(message);
  });

  it("un lien de confirmation expiré permet de renvoyer l'e-mail", async () => {
    show(LoginRoute, "/login?verified=1&error=TOKEN_EXPIRED");
    expect(screen.getByRole("alert").textContent).toContain("lien de confirmation");
    expect(screen.queryByText("Adresse confirmée. Connectez-vous.")).toBeNull();
    click("Renvoyer l'e-mail de confirmation");
    expect(mocks.client.sendVerificationEmail).not.toHaveBeenCalled();
    fill("E-mail", " ana@x.fr ");
    click("Renvoyer l'e-mail de confirmation");
    await screen.findByRole("status");
    expect(mocks.client.sendVerificationEmail).toHaveBeenCalledWith({
      email: "ana@x.fr",
      callbackURL: "/login?verified=1",
    });
  });

  it("demande le mot de passe quand Google ne peut pas être rattaché", () => {
    show(LoginRoute, "/login?error=account_not_linked");
    expect(screen.getByRole("alert").textContent).toContain("avec votre mot de passe");
  });

  it("lance Google avec les bonnes destinations et explique son absence", async () => {
    mocks.client.signIn.social.mockResolvedValue({
      data: null,
      error: { status: 404, code: "PROVIDER_NOT_FOUND", message: "Provider not found" },
    });
    show(SignupRoute, "/signup");
    click("Continuer avec Google");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Google n'est pas encore configurée",
    );
    expect(mocks.client.signIn.social).toHaveBeenCalledWith({
      provider: "google",
      callbackURL: "/app",
      newUserCallbackURL: "/onboarding",
      errorCallbackURL: "/login",
    });
  });

  it("inscrit une seule fois puis ouvre /verify-email", async () => {
    const { container } = show(SignupRoute, "/signup");
    fillSignup();
    const form = container.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/verify-email" }));
    expect(mocks.client.signUp.email).toHaveBeenCalledTimes(1);
    expect(mocks.client.signUp.email).toHaveBeenCalledWith({
      name: "Ana Martin",
      email: "Ana@x.fr",
      password: GOOD,
      callbackURL: "/login?verified=1",
    });
  });

  it("efface l'ancienne erreur avant de vérifier à nouveau", () => {
    show(SignupRoute, "/signup");
    click("Créer mon workspace");
    expect(screen.getByRole("alert").textContent).toBe("Indiquez votre nom et votre e-mail.");
    fillSignup("court");
    click("Créer mon workspace");
    expect(screen.queryByText("Indiquez votre nom et votre e-mail.")).toBeNull();
    expect(screen.getByText("12 caractères minimum.")).toBeTruthy();
  });

  it("ouvre /verify-email même si le stockage de session est refusé", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("refusé", "SecurityError");
    });
    try {
      show(SignupRoute, "/signup");
      fillSignup();
      click("Créer mon workspace");
      await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/verify-email" }));
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it("n'exige que 12 caractères", async () => {
    const { container } = show(SignupRoute, "/signup");
    expect(screen.getByText("12 caractères minimum")).toBeTruthy();
    fillSignup("onzelettres");
    click("Créer mon workspace");
    expect(mocks.client.signUp.email).not.toHaveBeenCalled();
    expect(container.textContent).not.toMatch(/majuscule|chiffre|spécial/);
    fillSignup("douzelettres");
    click("Créer mon workspace");
    await waitFor(() => expect(mocks.client.signUp.email).toHaveBeenCalledTimes(1));
  });
});

describe("écrans par e-mail", () => {
  it("/verify-email renvoie le message à l'adresse inscrite", async () => {
    window.sessionStorage.setItem("lc-verify-email", "ana@x.fr");
    show(VerifyRoute, "/verify-email");
    expect((field("E-mail") as HTMLInputElement).value).toBe("ana@x.fr");
    click("Renvoyer l'e-mail");
    await screen.findByRole("status");
    expect(mocks.client.sendVerificationEmail).toHaveBeenCalledWith({
      email: "ana@x.fr",
      callbackURL: "/login?verified=1",
    });
  });

  it("/verify-email s'affiche même si le stockage de session est refusé", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("refusé", "SecurityError");
    });
    try {
      show(VerifyRoute, "/verify-email");
      expect((field("E-mail") as HTMLInputElement).value).toBe("");
    } finally {
      spy.mockRestore();
    }
  });

  it.each([ok, { data: null, error: { status: 500 } }])(
    "/forgot-password répond toujours pareil",
    async (result) => {
      mocks.client.requestPasswordReset.mockResolvedValue(result);
      show(ForgotRoute, "/forgot-password");
      fill("E-mail", " ana@x.fr ");
      click("Envoyer le lien");
      expect((await screen.findByRole("status")).textContent).toBe(NEUTRAL);
      expect(mocks.client.requestPasswordReset).toHaveBeenCalledWith({ email: "ana@x.fr" });
    },
  );

  it("/reset-password demande deux fois le mot de passe puis renvoie à la connexion", async () => {
    show(ResetRoute, "/reset-password?token=jeton-essai");
    fill("Nouveau mot de passe", GOOD);
    fill("Confirmer le mot de passe", `${GOOD}!`);
    click("Enregistrer");
    expect(mocks.client.resetPassword).not.toHaveBeenCalled();
    fill("Confirmer le mot de passe", GOOD);
    click("Enregistrer");
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        href: "/login?reset=1",
        reloadDocument: true,
      }),
    );
    expect(mocks.client.resetPassword).toHaveBeenCalledWith({
      newPassword: GOOD,
      token: "jeton-essai",
    });
  });

  it("/reset-password retire le jeton de l'adresse et l'utilise quand même (StrictMode)", async () => {
    show(ResetRoute, "/reset-password?token=jeton-strict", true);
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(window.location.pathname).toBe("/reset-password");
    expect(screen.queryByRole("alert")).toBeNull();
    fill("Nouveau mot de passe", GOOD);
    fill("Confirmer le mot de passe", GOOD);
    click("Enregistrer");
    await waitFor(() =>
      expect(mocks.client.resetPassword).toHaveBeenCalledWith({
        newPassword: GOOD,
        token: "jeton-strict",
      }),
    );
  });

  it("/reset-password n'envoie pas l'adresse avec le jeton aux autres sites", () => {
    const head = ResetRoute.options.head as () => { meta: Record<string, string>[] };
    expect(head().meta).toContainEqual({ name: "referrer", content: "no-referrer" });
  });

  it("/reset-password refuse un lien périmé et propose d'en demander un autre", async () => {
    mocks.client.resetPassword.mockResolvedValue({
      data: null,
      error: { status: 400, code: "INVALID_TOKEN" },
    });
    show(ResetRoute, "/reset-password?token=perime");
    fill("Nouveau mot de passe", GOOD);
    fill("Confirmer le mot de passe", GOOD);
    click("Enregistrer");
    expect((await screen.findByRole("alert")).textContent).toBe("Ce lien n'est plus valide.");
    expect(screen.getByText("Demander un nouveau lien").getAttribute("href")).toBe(
      "/forgot-password",
    );
  });

  it("/reset-password sans jeton n'affiche pas le formulaire", () => {
    const { container } = show(ResetRoute, "/reset-password");
    expect(screen.getByRole("alert").textContent).toBe("Ce lien n'est plus valide.");
    expect(container.querySelector("form")).toBeNull();
  });
});

describe("/onboarding", () => {
  it("exige la même session que /app", async () => {
    const beforeLoad = OnboardingRoute.options.beforeLoad as () => unknown;
    await beforeLoad();
    expect(mocks.requireWorkspaceUser).toHaveBeenCalledTimes(1);
  });
});
