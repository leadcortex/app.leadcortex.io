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
import {
  adminStepUp,
  getAdminOverview,
  getAdminStatus,
  grantComplimentaryAccess,
  listAdminJournal,
  listComplimentaryAccess,
  revokeComplimentaryAccess,
} from "@server/auth/admin.functions";
import { formatDateFr } from "@/lib/payment/order";

// Espace admin minimal. Les 4 portes sont vérifiées côté serveur ; un non-admin reçoit une page 404.
export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Sonavit" }, { name: "robots", content: "noindex" }] }),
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
    <AuthShell title="Ajoutez Sonavit à votre application d'authentification.">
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
      <ComplimentaryAccess />
      <Journal />
    </AuthShell>
  );
}

type JournalRow = { at: Date; action: string; ip: string | null; detail: string | null };

const ACTION_LABELS: Record<string, string> = {
  "admin.step_up": "Code validé",
  "admin.step_up_failed": "Code refusé",
  "admin.overview": "Chiffres affichés",
  "admin.access.grant": "Accès offert",
  "admin.access.revoke": "Accès retiré",
  "admin.access.list": "Accès offerts affichés",
  "admin.journal.list": "Journal affiché",
};

/** Journal des actions admin : repérer un code refusé ou une adresse IP inconnue. */
function Journal() {
  const router = useRouter();
  const [rows, setRows] = useState<JournalRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();

  const load = () => {
    setError(null);
    run(async () => {
      try {
        setRows(await listAdminJournal());
      } catch {
        setError("Session admin expirée.");
        await router.invalidate();
      }
    });
  };

  return (
    <div className="mt-12 space-y-4">
      <h2 className="text-sm font-medium">Journal</h2>
      <button
        type="button"
        disabled={busy}
        onClick={load}
        className="text-[13px] font-medium text-primary hover:underline"
      >
        Afficher les 50 dernières actions
      </button>
      <AuthError message={error} />
      {rows && (
        <ul className="space-y-2 text-sm">
          {rows.map((row, index) => (
            <li key={index} className="break-all">
              <span className="tabular-nums text-muted-foreground">
                {new Date(row.at).toLocaleString("fr-FR")}
              </span>{" "}
              ·{" "}
              <span className={row.action.endsWith("_failed") ? "text-destructive" : undefined}>
                {ACTION_LABELS[row.action] ?? row.action}
              </span>
              {row.detail && <span className="text-muted-foreground"> · {row.detail}</span>}
              {row.ip && <span className="text-muted-foreground"> · {row.ip}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Offered = { email: string; until: Date; reason: string | null };

const DURATIONS = [
  ["1m", "1 mois"],
  ["3m", "3 mois"],
  ["1y", "1 an"],
  ["forever", "Sans fin"],
] as const;

/** Accès offert sans Stripe : offrir (ou prolonger), lister, retirer. */
function ComplimentaryAccess() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [duration, setDuration] = useState<(typeof DURATIONS)[number][0]>("1m");
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<Offered[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSubmitLock();

  const act = (work: () => Promise<string | null>) => {
    setError(null);
    setMessage(null);
    run(async () => {
      try {
        setMessage(await work());
        setRows(await listComplimentaryAccess());
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Session admin expirée.");
        await router.invalidate();
      }
    });
  };

  const grant = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    act(async () => {
      const { message } = await grantComplimentaryAccess({ data: { email, duration, reason } });
      setEmail("");
      setReason("");
      return message;
    });
  };

  return (
    <div className="mt-10 space-y-4">
      <h2 className="text-sm font-medium">Accès offerts</h2>
      <form onSubmit={grant} className="space-y-4" noValidate>
        <AuthField
          label="E-mail du compte"
          type="email"
          name="email"
          value={email}
          onChange={setEmail}
        />
        <label className="block text-[13px] font-medium">
          Durée
          <select
            value={duration}
            onChange={(e) => setDuration(e.target.value as typeof duration)}
            className="mt-2 flex h-11 w-full rounded-lg border border-input bg-background px-3 text-base md:h-10 md:text-sm"
          >
            {DURATIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <AuthField
          label="Raison (facultatif)"
          type="text"
          name="reason"
          value={reason}
          onChange={setReason}
        />
        {message && <p className="text-sm">{message}</p>}
        <AuthError message={error} />
        <AuthSubmit disabled={busy || !email.trim()}>Offrir</AuthSubmit>
      </form>
      <button
        type="button"
        disabled={busy}
        onClick={() => act(async () => null)}
        className="text-[13px] font-medium text-primary hover:underline"
      >
        Afficher les accès offerts
      </button>
      {rows && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">Aucun accès offert en cours.</p>
      )}
      {rows && rows.length > 0 && (
        <ul className="space-y-2 text-sm">
          {rows.map((row) => (
            <li key={row.email} className="flex items-center justify-between gap-3">
              <span className="min-w-0 break-all">
                {row.email} ·{" "}
                {new Date(row.until).getUTCFullYear() < 9999
                  ? `jusqu'au ${formatDateFr(new Date(row.until))}`
                  : "sans fin"}
                {row.reason && <span className="text-muted-foreground"> · {row.reason}</span>}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await revokeComplimentaryAccess({ data: { email: row.email } });
                    return null;
                  })
                }
                className="shrink-0 text-[13px] font-medium text-destructive hover:underline"
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
