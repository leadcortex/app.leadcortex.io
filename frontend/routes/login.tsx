// frontend/routes/login.tsx

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthSkeleton } from "@/components/skeletons";
import {
  AUTH_LINK,
  AuthDivider,
  AuthError,
  AuthField,
  AuthNotice,
  AuthSecondaryButton,
  AuthShell,
  AuthSubmit,
  googleSignIn,
  PasswordField,
  LocalQuickSignIn,
  SocialSignIn,
  useSubmitLock,
  VERIFIED_CALLBACK,
} from "@/components/auth/auth-form";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { betterAuthClient } from "@/lib/auth/better-auth-client";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [{ title: "Connexion · LeadCortex" }, { name: "robots", content: "noindex" }],
  }),
  pendingComponent: () => <AuthSkeleton />,
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deadLink, setDeadLink] = useState(false);
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
  const { busy, run } = useSubmitLock();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    if (error && params.has("verified")) {
      setDeadLink(true);
      setGlobalError("Ce lien de confirmation n'est plus valide. Demandez-en un nouveau.");
    } else if (error === "account_not_linked") {
      setGlobalError(authErrorMessage({ code: error }));
    } else if (error) {
      setGlobalError("Connexion Google annulée ou échouée. Réessayez.");
    } else if (params.has("verified")) {
      setNotice("Adresse confirmée. Connectez-vous.");
    } else if (params.has("reset")) {
      setNotice("Mot de passe modifié. Connectez-vous.");
    }
  }, []);

  const clearMessages = () => {
    setEmailError(null);
    setGlobalError(null);
    setNotice(null);
  };

  const handleGoogleSignIn = () => run(googleSignIn(setGlobalError));

  const handleResend = () => {
    clearMessages();
    const address = email.trim();
    if (!address) {
      setEmailError("Saisissez votre e-mail pour recevoir un nouveau lien.");
      return;
    }
    run(async () => {
      try {
        const { error } = await betterAuthClient.sendVerificationEmail({
          email: address,
          callbackURL: VERIFIED_CALLBACK,
        });
        if (error) setGlobalError(authErrorMessage(error));
        else setNotice("Si cette adresse attend une confirmation, un e-mail vient d'être envoyé.");
      } catch {
        setGlobalError("L'envoi a échoué. Réessayez.");
      }
    });
  };

  const handleEmailSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    clearMessages();
    const address = email.trim();
    if (!address || !password) {
      setGlobalError("Indiquez votre e-mail et votre mot de passe.");
      return;
    }
    run(async () => {
      try {
        const { data, error } = await betterAuthClient.signIn.email({ email: address, password });
        if (error) {
          setGlobalError(authErrorMessage(error));
          return;
        }
        if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
          setNeedCode(true);
          return;
        }
        await navigate({ href: "/app", reloadDocument: true });
        return "leaving";
      } catch {
        setGlobalError("La connexion a échoué. Réessayez.");
      }
    });
  };

  // Compte avec double authentification : code de l'application ou code de secours.
  const handleCodeSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    clearMessages();
    const value = code.trim();
    run(async () => {
      try {
        const { error } = /^\d{6}$/.test(value)
          ? await betterAuthClient.twoFactor.verifyTotp({ code: value })
          : await betterAuthClient.twoFactor.verifyBackupCode({ code: value });
        if (error) {
          setGlobalError("Code invalide.");
          return;
        }
        await navigate({ href: "/app", reloadDocument: true });
        return "leaving";
      } catch {
        setGlobalError("La vérification a échoué. Réessayez.");
      }
    });
  };

  if (needCode) {
    return (
      <AuthShell title="Double authentification.">
        <form method="post" onSubmit={handleCodeSubmit} className="space-y-4" noValidate>
          <AuthField
            label="Code de l'application ou code de secours"
            type="text"
            name="code"
            placeholder="123456"
            autoComplete="one-time-code"
            value={code}
            onChange={setCode}
          />
          <AuthError message={globalError} />
          <div className="pt-2">
            <AuthSubmit disabled={busy || !code.trim()}>
              {busy ? "Vérification…" : "Valider"}
            </AuthSubmit>
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Bon retour.">
      <SocialSignIn onGoogle={handleGoogleSignIn} busy={busy} />
      <LocalQuickSignIn />
      <AuthDivider />
      <form method="post" onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
        <AuthField
          label="E-mail"
          type="email"
          name="email"
          placeholder="vous@entreprise.fr"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          error={emailError}
        />
        <PasswordField
          label="Mot de passe"
          name="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        >
          <p className="mt-2 text-right text-[13px]">
            <Link to="/forgot-password" className={AUTH_LINK}>
              Mot de passe oublié ?
            </Link>
          </p>
        </PasswordField>
        <AuthNotice message={notice} />
        <AuthError message={globalError} />
        {deadLink && (
          <AuthSecondaryButton onClick={handleResend} disabled={busy}>
            Renvoyer l'e-mail de confirmation
          </AuthSecondaryButton>
        )}
        <div className="pt-2">
          <AuthSubmit disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</AuthSubmit>
        </div>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Pas encore de compte ?{" "}
        <Link to="/signup" className={AUTH_LINK}>
          Créer un workspace
        </Link>
      </p>
    </AuthShell>
  );
}
