// frontend/components/mailbox/mailbox.tsx
// Boîte mail façon Gmail : dossiers, recherche, liste de conversations, lecture.

import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Inbox,
  Mail,
  MailOpen,
  Pencil,
  RefreshCw,
  Star,
  Tag,
  Trash2,
  type Icon as IconType,
} from "@/components/icons";
import { cn } from "@/lib/core/utils";
import type {
  MailAccountSummary,
  MailAction,
  MailLabel,
  MailThread,
  MailThreadPage,
  MailThreadSummary,
} from "@shared/types/mail-types";
import { mailFetch, postAction } from "./mail-api";
import { Compose, EMPTY_FIELDS, type ComposeState } from "./compose";
import { ThreadView } from "./thread-view";

export type MailSearch = { label?: string; q?: string; thread?: string };

const UNDO: Partial<Record<MailAction, [done: string, reverse: MailAction]>> = {
  archive: ["Archivé", "inbox"],
  trash: ["Mis à la corbeille", "untrash"],
  spam: ["Signalé comme spam", "unspam"],
};

function listDate(value: string): string {
  const date = new Date(value);
  const today = new Date().toDateString() === date.toDateString();
  return date.toLocaleString(
    "fr-FR",
    today ? { timeStyle: "short" } : { day: "numeric", month: "short" },
  );
}

export function Mailbox({
  accounts,
  search,
  onSearch,
}: {
  accounts: MailAccountSummary[];
  search: MailSearch;
  onSearch: (next: MailSearch) => void;
}) {
  const [accountId, setAccountId] = useState(accounts[0]!.id);
  const account = accounts.find((item) => item.id === accountId) ?? accounts[0]!;
  const label = search.label ?? "INBOX";
  const q = search.q ?? "";
  const threadId = search.thread;
  const [typed, setTyped] = useState(q);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [compose, setCompose] = useState<ComposeState | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const key = ["mail", account.id] as const;

  useEffect(() => setTyped(q), [q]);
  useEffect(() => setChecked(new Set()), [label, q, account.id]);

  const labels = useQuery({
    queryKey: [...key, "labels"],
    queryFn: () => mailFetch<{ labels: MailLabel[] }>(`labels?accountId=${account.id}`),
    refetchInterval: 60_000,
    retry: false,
  });

  const list = useInfiniteQuery({
    queryKey: [...key, "threads", label, q],
    queryFn: ({ pageParam }) =>
      mailFetch<MailThreadPage>(
        `threads?${new URLSearchParams({ accountId: account.id, label, q, pageToken: pageParam })}`,
      ),
    initialPageParam: "",
    getNextPageParam: (page) => page.nextPageToken ?? undefined,
    refetchInterval: 60_000,
    retry: false,
  });
  const threads = list.data?.pages.flatMap((page) => page.threads) ?? [];

  const opened = useQuery({
    queryKey: [...key, "thread", threadId],
    queryFn: () =>
      mailFetch<MailThread>(
        `thread?${new URLSearchParams({
          accountId: account.id,
          id: threadId!,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })}`,
      ),
    enabled: Boolean(threadId),
    retry: false,
  });

  const refresh = () => client.invalidateQueries({ queryKey: key });

  const act = async (action: MailAction, ids: string[], labelId?: string, quiet = false) => {
    try {
      await postAction(account.id, action, ids, labelId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Action impossible.");
      return;
    }
    setChecked(new Set());
    const undo = UNDO[action];
    if (undo && !quiet) {
      toast.success(undo[0], {
        action: { label: "Annuler", onClick: () => void act(undo[1], ids, undefined, true) },
      });
    }
    // Quitter la conversation quand elle sort de la vue (comme Gmail).
    if (threadId && ids.includes(threadId) && (undo || action === "unread")) {
      onSearch({ ...search, thread: undefined });
    }
    // La liste met les messages à jour ; le fil ouvert garde son état déplié.
    await client.invalidateQueries({ queryKey: [...key, "threads"] });
    await client.invalidateQueries({ queryKey: [...key, "labels"] });
    if (action !== "read" && action !== "unread") {
      await client.invalidateQueries({ queryKey: [...key, "thread"] });
    }
  };

  const open = (thread: MailThreadSummary) => {
    onSearch({ ...search, thread: thread.id });
    if (thread.unread && account.canWrite) void act("read", [thread.id]);
  };

  const newMessage = () => setCompose({ mode: "new", fields: EMPTY_FIELDS });

  // Raccourcis Gmail.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (compose || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest("input, textarea, select, [contenteditable=true], [role=menu]")) return;
      const index = threads.findIndex((thread) => thread.id === threadId);
      const ids = threadId ? [threadId] : [...checked];
      const canAct = account.canWrite && ids.length > 0;
      const message = opened.data?.messages.at(-1);
      if (event.key === "j" || event.key === "k") {
        const next = threads[event.key === "j" ? index + 1 : Math.max(index - 1, 0)];
        if (next) open(next);
      } else if (event.key === "u") onSearch({ ...search, thread: undefined });
      else if (event.key === "/") searchRef.current?.focus();
      else if (event.key === "c" && account.canWrite) newMessage();
      else if (event.key === "e" && canAct) void act("archive", ids);
      else if (event.key === "#" && canAct) void act("trash", ids);
      else if (event.key === "r" && account.canWrite && message) {
        setCompose({ mode: "reply", fields: message.reply, sourceMessageId: message.id });
      } else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const allLabels = labels.data?.labels ?? [];
  const userLabels = allLabels.filter((item) => item.kind === "user");

  const actions = (ids: string[], labelIds: string[], unread: boolean) => (
    <div className="flex flex-wrap items-center gap-1">
      {(
        [
          label === "TRASH" ? ["untrash", "Restaurer", Inbox] : ["trash", "Corbeille", Trash2],
          labelIds.includes("INBOX")
            ? ["archive", "Archiver", Archive]
            : ["inbox", "Remettre en boîte de réception", Inbox],
          unread
            ? ["read", "Marquer comme lu", MailOpen]
            : ["unread", "Marquer comme non lu", Mail],
          labelIds.includes("SPAM")
            ? ["unspam", "Ce n’est pas un spam", Inbox]
            : ["spam", "Signaler comme spam", AlertTriangle],
          labelIds.includes("STARRED")
            ? ["unstar", "Ne plus suivre", Star]
            : ["star", "Suivre", Star],
        ] satisfies Array<[MailAction, string, IconType]>
      ).map(([action, title, Icon]) => (
        <Button
          key={action}
          variant="ghost"
          size="icon"
          title={title}
          aria-label={title}
          onClick={() => void act(action, ids)}
        >
          <Icon className={cn("size-4", action === "unstar" && "text-warning")} />
        </Button>
      ))}
      {userLabels.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" title="Libellés" aria-label="Libellés">
              <Tag className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-80 overflow-y-auto">
            {userLabels.map((item) => {
              const has = labelIds.includes(item.id);
              return (
                <DropdownMenuItem
                  key={item.id}
                  onSelect={() => void act(has ? "removeLabel" : "addLabel", ids, item.id)}
                >
                  {has ? `Retirer « ${item.name} »` : item.name}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  // Libellés connus de la sélection : ceux du dossier affiché.
  const selectionLabels = label === "ALL" || q ? [] : [label];

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <nav
        aria-label="Dossiers"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 md:w-52 md:flex-col md:overflow-y-auto md:border-r md:border-b-0"
      >
        {account.canWrite && (
          <Button className="shrink-0 md:mb-2" onClick={newMessage}>
            <Pencil className="size-4" /> Nouveau message
          </Button>
        )}
        {allLabels.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={!q && item.id === label ? "page" : undefined}
            onClick={() => onSearch({ label: item.id })}
            className={cn(
              "flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap hover:bg-muted",
              !q && item.id === label && "bg-muted font-semibold",
            )}
          >
            <span className="truncate">{item.name}</span>
            {item.unread > 0 && <span className="text-xs tabular-nums">{item.unread}</span>}
          </button>
        ))}
        <div className="shrink-0 space-y-1 md:mt-auto md:pt-4">
          {accounts.length > 1 ? (
            <select
              aria-label="Compte Gmail"
              value={account.id}
              onChange={(event) => {
                setAccountId(event.target.value);
                onSearch({});
              }}
              className="w-full rounded-md border border-border bg-background p-1 text-xs"
            >
              {accounts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.address}
                </option>
              ))}
            </select>
          ) : (
            <p className="truncate px-3 text-xs text-muted-foreground">{account.address}</p>
          )}
          <a href="/auth/gmail" className="block px-3 text-xs underline underline-offset-2">
            Ajouter un compte
          </a>
        </div>
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {!account.canWrite && (
          <p className="border-b border-border bg-muted px-4 py-2 text-xs">
            Ce compte est connecté en lecture seule.{" "}
            <a href="/auth/gmail" className="font-semibold underline underline-offset-2">
              Reconnecter Gmail
            </a>{" "}
            pour trier et envoyer.
          </p>
        )}
        <form
          role="search"
          className="flex items-center gap-2 border-b border-border p-2"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch({ label, q: typed.trim() || undefined });
          }}
        >
          <Input
            ref={searchRef}
            type="search"
            aria-label="Rechercher dans les messages"
            placeholder="Rechercher (from:, to:, has:attachment…)"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              if (!event.target.value && q) onSearch({ label });
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Actualiser"
            aria-label="Actualiser"
            onClick={() => void refresh()}
          >
            <RefreshCw className={cn("size-4", list.isFetching && "animate-spin")} />
          </Button>
        </form>

        {threadId ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background px-2 py-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Retour à la liste"
                onClick={() => onSearch({ ...search, thread: undefined })}
              >
                <ArrowLeft className="size-4" />
              </Button>
              {account.canWrite && opened.data && actions([threadId], opened.data.labelIds, false)}
            </div>
            {opened.isPending && <p className="p-4 text-sm text-muted-foreground">Chargement…</p>}
            {opened.error && (
              <p role="alert" className="p-4 text-sm text-destructive">
                {opened.error.message}
              </p>
            )}
            {opened.data && (
              <ThreadView
                key={opened.data.id}
                accountId={account.id}
                me={account.address}
                thread={opened.data}
                canWrite={account.canWrite}
                onCompose={setCompose}
              />
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {account.canWrite && threads.length > 0 && (
              <div className="flex items-center gap-2 border-b border-border px-4 py-1">
                <Checkbox
                  aria-label="Tout sélectionner"
                  checked={checked.size > 0 && checked.size === Math.min(threads.length, 50)}
                  onCheckedChange={(value) =>
                    setChecked(new Set(value ? threads.slice(0, 50).map((t) => t.id) : []))
                  }
                />
                {checked.size > 0 && (
                  <>
                    <span className="text-xs">{checked.size} sélectionné(s)</span>
                    {actions(
                      [...checked],
                      selectionLabels,
                      threads.some((t) => checked.has(t.id) && t.unread),
                    )}
                  </>
                )}
              </div>
            )}
            {list.isPending && <p className="p-4 text-sm text-muted-foreground">Chargement…</p>}
            {list.error && (
              <div role="alert" className="space-y-2 p-4 text-sm">
                <p className="text-destructive">{list.error.message}</p>
                <Button size="sm" variant="outline" onClick={() => void list.refetch()}>
                  Réessayer
                </Button>{" "}
                <a href="/auth/gmail" className="underline underline-offset-2">
                  Reconnecter Gmail
                </a>
              </div>
            )}
            {list.isSuccess && threads.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">Aucune conversation ici.</p>
            )}
            <ul>
              {threads.map((thread) => (
                <li
                  key={thread.id}
                  className={cn(
                    "flex items-center gap-2 border-b border-border px-4 hover:bg-muted",
                    thread.unread && "font-semibold",
                  )}
                >
                  {account.canWrite && (
                    <>
                      <Checkbox
                        aria-label={`Sélectionner ${thread.subject}`}
                        checked={checked.has(thread.id)}
                        onCheckedChange={() =>
                          setChecked((current) => {
                            const next = new Set(current);
                            if (!next.delete(thread.id)) next.add(thread.id);
                            return next;
                          })
                        }
                      />
                      <button
                        type="button"
                        aria-label={thread.starred ? "Ne plus suivre" : "Suivre"}
                        aria-pressed={thread.starred}
                        className="p-1"
                        onClick={() => void act(thread.starred ? "unstar" : "star", [thread.id])}
                      >
                        <Star
                          className={cn(
                            "size-4",
                            thread.starred ? "text-warning" : "text-muted-foreground opacity-40",
                          )}
                        />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => open(thread)}
                    className="grid min-w-0 flex-1 grid-cols-[1fr_auto] gap-x-3 py-2 text-left text-sm lg:grid-cols-[12rem_1fr_auto]"
                  >
                    <span className="truncate">
                      {thread.unread && <span className="sr-only">Non lu : </span>}
                      {thread.participants}
                      {thread.count > 1 && (
                        <span className="ml-1 text-xs text-muted-foreground">{thread.count}</span>
                      )}
                    </span>
                    <span className="order-3 col-span-2 truncate lg:order-none lg:col-span-1">
                      {thread.draft && <span className="mr-1 text-destructive">Brouillon</span>}
                      {thread.subject}
                      <span className="font-normal text-muted-foreground"> · {thread.snippet}</span>
                    </span>
                    <time className="text-xs tabular-nums">{listDate(thread.date)}</time>
                  </button>
                </li>
              ))}
            </ul>
            {list.hasNextPage && (
              <div className="p-4 text-center">
                <Button
                  variant="outline"
                  disabled={list.isFetchingNextPage}
                  onClick={() => void list.fetchNextPage()}
                >
                  {list.isFetchingNextPage ? "Chargement…" : "Messages plus anciens"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {compose && (
        <Compose
          accountId={account.id}
          state={compose}
          onClose={() => setCompose(null)}
          onDone={() => void refresh()}
        />
      )}
    </div>
  );
}
