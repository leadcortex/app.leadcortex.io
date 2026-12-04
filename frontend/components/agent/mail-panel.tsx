// frontend/components/agent/mail-panel.tsx
// Emails compacts : chercher, lire, résumer, préparer et envoyer sur un clic.

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { ArrowLeft, Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText, type Agent, type AgentDraft } from "./use-agent";

export function MailPanel({ agent }: { agent: Agent }) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    work()
      .then(() => done && toast.success(done))
      .catch((e) => toast.error(errorText(e)))
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    if (!agent.accounts) agent.loadAccounts().catch((e) => setError(errorText(e)));
    // Chargement à l'ouverture seulement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (agent.draft) return <Draft agent={agent} draft={agent.draft} busy={busy} act={act} />;
  if (!agent.accounts) {
    return <p className="text-sm text-muted-foreground">{error || "Chargement…"}</p>;
  }
  if (agent.accounts.length === 0) {
    return (
      <Button asChild size="sm" className="self-start">
        <Link to="/app/emails">Connecter Gmail</Link>
      </Button>
    );
  }

  const thread = agent.thread;
  if (thread) {
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="mr-auto"
            onClick={() => agent.setThread(null)}
          >
            <ArrowLeft />
            Liste
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => act(agent.summarize)}>
            Résumer
          </Button>
          <Button size="sm" disabled={busy} onClick={() => act(agent.prepareReply)}>
            {busy && <Loader2 className="animate-spin" />}
            Préparer la réponse
          </Button>
        </div>
        <p className="text-sm font-semibold">{thread.subject}</p>
        {agent.summary && (
          <p data-selectable className="whitespace-pre-wrap rounded-lg bg-surface p-3 text-sm">
            {agent.summary}
          </p>
        )}
        <ul data-selectable className="max-h-80 divide-y divide-border overflow-y-auto">
          {thread.messages.map((m) => (
            <li key={m.id} className="py-2 text-sm">
              <p className="text-xs text-muted-foreground">{m.from.name || m.from.email}</p>
              <p className="whitespace-pre-wrap break-words">{m.text || m.snippet}</p>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          act(() => agent.searchMail(query));
        }}
      >
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher dans les mails"
          placeholder="Rechercher dans les mails"
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="outline" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}
          Chercher
        </Button>
      </form>
      <Button variant="ghost" size="sm" className="self-start" onClick={agent.newDraft}>
        Nouveau message
      </Button>
      {agent.threads?.length === 0 && (
        <p className="text-sm text-muted-foreground">Aucune conversation.</p>
      )}
      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {agent.threads?.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => agent.openThread(t.id))}
              className="w-full py-2 text-left text-sm transition-colors hover:bg-secondary"
            >
              <span className={t.unread ? "block truncate font-semibold" : "block truncate"}>
                {t.subject || "(sans objet)"}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {t.participants} · {t.snippet}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Draft({
  agent,
  draft,
  busy,
  act,
}: {
  agent: Agent;
  draft: AgentDraft;
  busy: boolean;
  act: (work: () => Promise<unknown>, done?: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const set = (change: Partial<AgentDraft>) => {
    setConfirming(false);
    agent.setDraft({ ...draft, ...change });
  };
  const blocked = agent.account?.canWrite === false;
  return (
    <>
      {agent.account && (
        <p className="text-xs text-muted-foreground">De : {agent.account.address}</p>
      )}
      <Input
        value={draft.to}
        onChange={(e) => set({ to: e.target.value })}
        aria-label="À"
        placeholder="À"
      />
      <Input
        value={draft.subject}
        onChange={(e) => set({ subject: e.target.value })}
        aria-label="Objet"
        placeholder="Objet"
      />
      <Textarea
        value={draft.body}
        onChange={(e) => set({ body: e.target.value })}
        aria-label="Message"
        rows={8}
      />
      {blocked && (
        <p className="text-xs text-destructive">
          Reconnectez ce compte dans Emails pour enregistrer ou envoyer.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" className="mr-auto" onClick={() => agent.setDraft(null)}>
          Fermer
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || blocked}
          onClick={() => act(agent.storeDraft, "Brouillon enregistré dans Gmail")}
        >
          Enregistrer le brouillon
        </Button>
        <Button
          size="sm"
          disabled={busy || blocked || !draft.to.includes("@")}
          onClick={() => {
            if (!confirming) return setConfirming(true);
            act(agent.sendDraft, "E-mail envoyé");
          }}
        >
          {busy && <Loader2 className="animate-spin" />}
          {confirming ? "Confirmer l'envoi" : "Envoyer"}
        </Button>
      </div>
    </>
  );
}
