// frontend/routes/verify-email.tsx

import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthSkeleton } from "@/components/skeletons";
import {
  AUTH_LINK,
  AuthError,
  AuthField,
  AuthNotice,
  AuthShell,
  AuthSubmit,
  PENDING_EMAIL_KEY,
  useSubmitLock,
  VERIFIED_CALLBACK,
} from "@/components/auth/auth-form";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { betterAuthClient } from "@/lib/auth/better-auth-client";

export const Route = createFileRoute("/verify-email")({
  head: () => ({
    meta: [
      { title: "Confirmer votre e-mail · LeadCortex" },
      { name: "robots", content: "noindex" },
    ],
  }),
  pendingComponent: () => <AuthSkeleton />,
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();

  useEffect(() => {
    try {
      setEmail(window.sessionStorage.getItem(PENDING_EMAIL_KEY) ?? "");
    } catch {
      setEmail("");
    }
  }, []);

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

  return (
    <AuthShell
      title="Vérifiez vos e-mails."
      subtitle="Un e-mail vient d'être envoyé à l'adresse indiquée. Suivez ses instructions, et regardez aussi dans les indésirables."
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
          <AuthSubmit disabled={busy}>{busy ? "Envoi…" : "Renvoyer l'e-mail"}</AuthSubmit>
        </div>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Adresse déjà confirmée ?{" "}
        <Link to="/login" className={AUTH_LINK}>
          Se connecter
        </Link>
      </p>
    </AuthShell>
  );
}
