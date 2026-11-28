// frontend/routes/reset-password.tsx

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AuthSkeleton } from "@/components/skeletons";
import {
  AUTH_LINK,
  AuthError,
  AuthShell,
  AuthSubmit,
  PASSWORD_MIN_LENGTH,
  PasswordField,
  PasswordLength,
  useSubmitLock,
} from "@/components/auth/auth-form";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { betterAuthClient } from "@/lib/auth/better-auth-client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Nouveau mot de passe · LeadCortex" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  pendingComponent: () => <AuthSkeleton />,
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [token, setToken] = useState("");
  const [deadLink, setDeadLink] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();
  const linkRead = useRef(false);

  useEffect(() => {
    if (linkRead.current) return;
    linkRead.current = true;
    const params = new URLSearchParams(window.location.search);
    const value = params.get("token");
    if (!value || params.has("error")) setDeadLink(true);
    else setToken(value);
    window.history.replaceState(window.history.state, "", "/reset-password");
  }, []);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPasswordError(null);
    setConfirmError(null);
    setGlobalError(null);
    if (password.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(authErrorMessage({ code: "PASSWORD_TOO_SHORT" }));
      return;
    }
    if (password !== confirmPassword) {
      setConfirmError("Les mots de passe sont différents.");
      return;
    }
    run(async () => {
      try {
        const { error } = await betterAuthClient.resetPassword({ newPassword: password, token });
        if (error?.code === "INVALID_TOKEN") {
          setDeadLink(true);
          return;
        }
        if (error) {
          setGlobalError(authErrorMessage(error));
          return;
        }
        await navigate({ href: "/login?reset=1", reloadDocument: true });
        return "leaving";
      } catch {
        setGlobalError("La modification a échoué. Réessayez.");
      }
    });
  };

  return (
    <AuthShell title="Nouveau mot de passe.">
      {deadLink ? (
        <div className="space-y-4">
          <AuthError message={authErrorMessage({ code: "INVALID_TOKEN" })} />
          <p className="text-center text-sm">
            <Link to="/forgot-password" className={AUTH_LINK}>
              Demander un nouveau lien
            </Link>
          </p>
        </div>
      ) : (
        <form method="post" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <PasswordField
            label="Nouveau mot de passe"
            name="password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            error={passwordError}
          >
            <PasswordLength password={password} />
          </PasswordField>
          <PasswordField
            label="Confirmer le mot de passe"
            name="confirmPassword"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            error={confirmError}
          />
          <AuthError message={globalError} />
          <div className="pt-2">
            <AuthSubmit disabled={busy || !token}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </AuthSubmit>
          </div>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link to="/login" className={AUTH_LINK}>
          Retour à la connexion
        </Link>
      </p>
    </AuthShell>
  );
}
