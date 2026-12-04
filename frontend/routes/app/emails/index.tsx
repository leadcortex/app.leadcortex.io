// frontend/routes/app/emails/index.tsx

import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MailboxSkeleton } from "@/components/skeletons";
import { Button } from "@/components/ui/button";
import { Mailbox, type MailSearch } from "@/components/mailbox/mailbox";
import { mailFetch } from "@/components/mailbox/mail-api";
import { ProviderLogo } from "@/components/mailbox/provider-logos";
import { MAIL_CATEGORIES, type MailAccountSummary } from "@shared/types/mail-types";

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

export const Route = createFileRoute("/app/emails/")({
  head: () => ({ meta: [{ title: "Emails · LeadCortex" }] }),
  validateSearch: (search: Record<string, unknown>): MailSearch & { gmail?: string } => ({
    label: text(search.label),
    q: text(search.q),
    tab: MAIL_CATEGORIES.find((item) => item === search.tab),
    thread: text(search.thread),
    gmail: text(search.gmail),
  }),
  pendingComponent: () => <MailboxSkeleton />,
  component: EmailsPage,
});

const OAUTH_ERRORS: Record<string, string> = {
  denied: "L’autorisation Gmail a été annulée.",
  connect_error: "La connexion Gmail a échoué. Vérifiez la configuration Google Cloud.",
};

function EmailsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const accounts = useQuery({
    queryKey: ["mail-accounts"],
    queryFn: () => mailFetch<{ accounts: MailAccountSummary[] }>("accounts"),
    retry: false,
  });

  if (accounts.isPending) return <MailboxSkeleton />;
  const all = accounts.data?.accounts ?? [];
  const connected = all.filter((account) => account.status === "connected");

  if (connected.length) {
    return (
      <Mailbox
        accounts={connected}
        search={search}
        onSearch={(next) => void navigate({ search: next })}
      />
    );
  }

  const problem =
    (search.gmail && OAUTH_ERRORS[search.gmail]) ??
    accounts.error?.message ??
    (all.length ? "L’autorisation Gmail a expiré. Reconnectez votre compte." : null);

  return (
    <div className="flex h-full min-h-96 items-center justify-center p-6">
      <div className="max-w-md space-y-4 text-center">
        <ProviderLogo provider="gmail" className="mx-auto size-12" />
        <h1 className="text-xl font-semibold">Connectez votre Gmail</h1>
        <p className="text-sm text-muted-foreground">
          Lisez, triez et envoyez vos emails ici. Les messages restent chez Google, LeadCortex n’en
          garde aucune copie.
        </p>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <Button asChild>
          <a href="/auth/gmail">
            <ProviderLogo provider="gmail" className="size-4 rounded-sm bg-white" />
            {all.length ? "Reconnecter Gmail" : "Connecter Gmail"}
          </a>
        </Button>
      </div>
    </div>
  );
}
