// frontend/routes/forgot-password.tsx

import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AuthSkeleton } from "@/components/skeletons";
import {
  AUTH_LINK,
  AuthError,
  AuthField,
  AuthNotice,
  AuthShell,
  AuthSubmit,
  useSubmitLock,
} from "@/components/auth/auth-form";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { betterAuthClient } from "@/lib/auth/better-auth-client";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [{ title: "Mot de passe oublié · LeadCortex" }, { name: "robots", content: "noindex" }],
  }),
  pendingComponent: () => <AuthSkeleton />,
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setEmailError(null);
    setGlobalError(null);
    setNotice(null);
    const address = email.trim();
    if (!address) {
      setEmailError("Saisissez votre e-mail.");
      return;
    }
    run(async () => {
      try {
        const { error } = await betterAuthClient.requestPasswordReset({ email: address });
        if (error?.status === 429) setGlobalError(authErrorMessage(error));
        else if (error?.code === "INVALID_EMAIL" || error?.code === "VALIDATION_ERROR") {
          setEmailError(authErrorMessage({ code: "INVALID_EMAIL" }));
        } else setNotice("Si un compte existe, un e-mail vient d'être envoyé.");
      } catch {
        setGlobalError("L'envoi a échoué. Réessayez.");
      }
    });
  };

  return (
    <AuthShell
      title="Mot de passe oublié ?"
      subtitle="Indiquez votre e-mail pour recevoir un lien."
    >
      <form method="post" onSubmit={handleSubmit} className="space-y-4" noValidate>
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
        <AuthNotice message={notice} />
        <AuthError message={globalError} />
        <div className="pt-2">
          <AuthSubmit disabled={busy}>{busy ? "Envoi…" : "Envoyer le lien"}</AuthSubmit>
        </div>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link to="/login" className={AUTH_LINK}>
          Retour à la connexion
        </Link>
      </p>
    </AuthShell>
  );
}
