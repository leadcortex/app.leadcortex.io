// frontend/routes/admin.tsx

import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
  AuthError,
  AuthField,
  AuthShell,
  AuthSubmit,
  PasswordField,
  useSubmitLock,
} from "@/components/auth/auth-form";
import { betterAuthClient } from "@/lib/auth/better-auth-client";
import { adminStepUp, getAdminOverview, getAdminStatus } from "@server/auth/admin.functions";

// Espace admin minimal. Les 4 portes sont vérifiées côté serveur ; un non-admin reçoit une page 404.
export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "LeadCortex" }, { name: "robots", content: "noindex" }] }),
  loader: () => getAdminStatus(),
  component: AdminPage,
});

function AdminPage() {
  const status = Route.useLoaderData();
  if (!status.twoFactorEnabled) return <TwoFactorSetup />;
  if (!status.recent) return <StepUp />;
  return <Overview />;
}

function TwoFactorSetup() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();

  const enable = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    run(async () => {
      const { data, error } = await betterAuthClient.twoFactor.enable({ password });
      if (error || !data || data.method !== "totp") setError("Mot de passe incorrect.");
      else setSetup(data);
    });
  };

  const confirm = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    run(async () => {
      const { error } = await betterAuthClient.twoFactor.verifyTotp({ code: code.trim() });
      if (error) setError("Code invalide.");
      else await router.invalidate();
    });
  };

  if (!setup) {
    return (
      <AuthShell title="Activer la double authentification.">
        <form onSubmit={enable} className="space-y-4" noValidate>
          <PasswordField
            label="Mot de passe du compte"
            name="password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
          <AuthError message={error} />
          <AuthSubmit disabled={busy || !password}>Continuer</AuthSubmit>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Ajoutez LeadCortex à votre application d'authentification.">
      <form onSubmit={confirm} className="space-y-4" noValidate>
        <p className="text-sm">Lien à ouvrir ou à copier dans l'application :</p>
        <code className="block break-all text-xs">{setup.totpURI}</code>
        <p className="text-sm">Codes de secours, à garder hors ligne (affichés une seule fois) :</p>
        <code className="block whitespace-pre text-xs">{setup.backupCodes.join("\n")}</code>
        <AuthField
          label="Code à 6 chiffres"
          type="text"
          name="code"
          autoComplete="one-time-code"
          value={code}
          onChange={setCode}
        />
        <AuthError message={error} />
        <AuthSubmit disabled={busy || !code.trim()}>Activer</AuthSubmit>
      </form>
    </AuthShell>
  );
}

function StepUp() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    run(async () => {
      try {
        await adminStepUp({ data: { code } });
        await router.invalidate();
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Code invalide.");
      }
    });
  };

  return (
    <AuthShell title="Confirmez votre identité.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <AuthField
          label="Code de l'application ou code de secours"
          type="text"
          name="code"
          autoComplete="one-time-code"
          value={code}
          onChange={setCode}
        />
        <AuthError message={error} />
        <AuthSubmit disabled={busy || !code.trim()}>Valider</AuthSubmit>
      </form>
    </AuthShell>
  );
}

function Overview() {
  const router = useRouter();
  const [users, setUsers] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();

  const load = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(async () => {
      try {
        setUsers((await getAdminOverview()).users);
      } catch {
        setError("Session admin expirée.");
        await router.invalidate();
      }
    });
  };

  return (
    <AuthShell title="Administration.">
      <form onSubmit={load} className="space-y-4">
        {users !== null && <p className="text-sm">Comptes : {users}</p>}
        <AuthError message={error} />
        <AuthSubmit disabled={busy}>Afficher les chiffres</AuthSubmit>
      </form>
    </AuthShell>
  );
}
