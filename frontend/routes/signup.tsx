// frontend/routes/signup.tsx

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AuthSkeleton } from "@/components/skeletons";
import {
  AUTH_LINK,
  AuthDivider,
  AuthError,
  AuthField,
  AuthShell,
  AuthSubmit,
  googleSignIn,
  PASSWORD_MIN_LENGTH,
  PasswordField,
  PasswordLength,
  PENDING_EMAIL_KEY,
  LocalQuickSignIn,
  SocialSignIn,
  useSubmitLock,
  VERIFIED_CALLBACK,
} from "@/components/auth/auth-form";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { betterAuthClient } from "@/lib/auth/better-auth-client";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [{ title: "Créer un workspace · LeadCortex" }, { name: "robots", content: "noindex" }],
  }),
  pendingComponent: () => <AuthSkeleton />,
  component: SignupPage,
});

function SignupPage() {
  const navigate = useNavigate();
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const { busy, run } = useSubmitLock();

  const passwordsMatch = confirmPassword.length > 0 && confirmPassword === password;
  const showMismatch =
    !confirmError && confirmPassword.length >= password.length && confirmPassword.length > 0;

  const handleGoogleSignIn = () => run(googleSignIn(setGlobalError));

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setPasswordError(null);
    setConfirmError(null);
    setGlobalError(null);
    const formData = new FormData(e.currentTarget);
    const name = String(formData.get("fullName") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim();
    if (!name || !email) {
      setGlobalError("Indiquez votre nom et votre e-mail.");
      return;
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(authErrorMessage({ code: "PASSWORD_TOO_SHORT" }));
      return;
    }
    if (!passwordsMatch) {
      setConfirmError("Les mots de passe sont différents.");
      return;
    }

    run(async () => {
      try {
        const { error } = await betterAuthClient.signUp.email({
          name,
          email,
          password,
          callbackURL: VERIFIED_CALLBACK,
        });
        if (error) {
          setGlobalError(authErrorMessage(error));
          return;
        }
        try {
          window.sessionStorage.setItem(PENDING_EMAIL_KEY, email);
          // eslint-disable-next-line no-empty
        } catch {}
        await navigate({ to: "/verify-email" });
        return "leaving";
      } catch {
        setGlobalError("La création du compte a échoué. Réessayez.");
      }
    });
  };

  return (
    <AuthShell title="Créez votre workspace." subtitle="50 crédits offerts, sans carte bancaire.">
      <SocialSignIn onGoogle={handleGoogleSignIn} busy={busy} />
      <LocalQuickSignIn />
      <AuthDivider />
      <form method="post" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <AuthField label="Nom complet" type="text" name="fullName" autoComplete="name" />
        <AuthField
          label="E-mail professionnel"
          type="email"
          name="email"
          placeholder="vous@entreprise.fr"
          autoComplete="email"
        />
        <PasswordField
          label="Mot de passe"
          name="password"
          value={password}
          onChange={(v) => {
            setPassword(v);
            if (passwordError) setPasswordError(null);
            if (confirmError && v === confirmPassword) setConfirmError(null);
          }}
          autoComplete="new-password"
          error={passwordError}
        >
          <PasswordLength password={password} />
        </PasswordField>
        <PasswordField
          label="Confirmer le mot de passe"
          name="confirmPassword"
          value={confirmPassword}
          onChange={(v) => {
            setConfirmPassword(v);
            if (confirmError) setConfirmError(null);
          }}
          autoComplete="new-password"
          error={confirmError}
        >
          {showMismatch && !passwordsMatch && (
            <p className="mt-1 text-xs text-destructive">Les mots de passe sont différents.</p>
          )}
        </PasswordField>

        <AuthError message={globalError} />
        <div className="pt-2">
          <AuthSubmit disabled={busy}>{busy ? "Création…" : "Créer mon workspace"}</AuthSubmit>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          En continuant, vous acceptez les{" "}
          <Link to="/legal/cgu" className="underline underline-offset-4 hover:text-foreground">
            CGU
          </Link>{" "}
          et la{" "}
          <Link
            to="/legal/confidentialite"
            className="underline underline-offset-4 hover:text-foreground"
          >
            politique de confidentialité
          </Link>
          .
        </p>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Déjà un compte ?{" "}
        <Link to="/login" className={AUTH_LINK}>
          Se connecter
        </Link>
      </p>
    </AuthShell>
  );
}
