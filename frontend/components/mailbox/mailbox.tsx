// frontend/components/mailbox/mailbox.tsx
// Boîte mail façon Gmail : dossiers, recherche, liste de conversations, lecture.

import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { useFileDrop } from "@/hooks/use-file-drop";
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
  PanelLeft,
  Pencil,
  RefreshCw,
  Search,
  Star,
  Tag,
  Trash2,
  X,
  type Icon as IconType,
} from "@/components/icons";
import { cn } from "@/lib/core/utils";
import type {
  MailAccountSummary,
  MailAction,
  MailCategory,
  MailLabel,
  MailThread,
  MailThreadPage,
  MailThreadSummary,
} from "@shared/types/mail-types";
import { mailFetch, postAction } from "./mail-api";
import { Compose, EMPTY_FIELDS, type ComposeState } from "./compose";
import { ThreadView } from "./thread-view";
import { CATEGORIES, FolderNav } from "./folder-nav";
import { AccountAvatar, AccountMenu, usePhotos } from "./account-menu";
import { SenderAvatar } from "./sender-avatar";

export type MailSearch = { label?: string; q?: string; tab?: MailCategory; thread?: string };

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

const ACCOUNT_KEY = "lc.mail.account";

export function Mailbox({
  accounts,
  search,
  onSearch,
}: {
  accounts: MailAccountSummary[];
  search: MailSearch;
  onSearch: (next: MailSearch) => void;
}) {
  // Le dernier compte ouvert est repris à la visite suivante.
  const [accountId, setAccountId] = useState(
    () => localStorage.getItem(ACCOUNT_KEY) ?? accounts[0]!.id,
  );
  const account = accounts.find((item) => item.id === accountId) ?? accounts[0]!;
  const label = search.label ?? "INBOX";
  const q = search.q ?? "";
  const tab = search.tab ?? "primary";
  const category = !q && label === "INBOX" ? tab : "";
  const threadId = search.thread;
  const [drawer, setDrawer] = useState(false);
  const isMobile = useIsMobile();
  const longPress = useRef<{ timer?: number; done: boolean }>({ done: false });
  const photos = usePhotos(account.id);
  const [typed, setTyped] = useState(q);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [compose, setCompose] = useState<ComposeState | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const key = ["mail", account.id] as const;

  useEffect(() => setTyped(q), [q]);
  useEffect(() => setChecked(new Set()), [label, q, category, account.id]);

  const labels = useQuery({
    queryKey: [...key, "labels"],
    queryFn: () => mailFetch<{ labels: MailLabel[] }>(`labels?accountId=${account.id}`),
    refetchInterval: 60_000,
    retry: false,
  });

  const list = useInfiniteQuery({
    queryKey: [...key, "threads", label, q, category],
    queryFn: ({ pageParam }) =>
      mailFetch<MailThreadPage>(
        `threads?${new URLSearchParams({
          accountId: account.id,
          label,
          q,
          category,
          pageToken: pageParam,
        })}`,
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

  // Un fichier déposé sur la boîte ouvre un message avec la pièce jointe.
  const drop = useFileDrop({
    onDrop: (files) => setCompose({ mode: "new", fields: EMPTY_FIELDS, files }),
    enabled: account.canWrite,
    label: "dans un nouveau message",
  });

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

  const toggle = (id: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const switchAccount = (id: string) => {
    localStorage.setItem(ACCOUNT_KEY, id);
    setAccountId(id);
    setDrawer(false);
    onSearch({});
  };

  const stopPress = () => window.clearTimeout(longPress.current.timer);

  // Téléphone : maintenir sélectionne ; ensuite un simple toucher ajoute ou retire.
  const touch = (id: string) =>
    isMobile && account.canWrite
      ? {
          onTouchStart: () => {
            longPress.current.done = false;
            longPress.current.timer = window.setTimeout(() => {
              longPress.current.done = true;
              navigator.vibrate?.(20);
              toggle(id);
            }, 450);
          },
          onTouchEnd: stopPress,
          onTouchMove: stopPress,
          onTouchCancel: stopPress,
          onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
          onClickCapture: (event: React.MouseEvent) => {
            if (!longPress.current.done && checked.size === 0) return;
            event.preventDefault();
            event.stopPropagation();
            if (!longPress.current.done) toggle(id);
            longPress.current.done = false;
          },
        }
      : {};

  // Ordinateur : clic droit, appliqué à la sélection si la ligne en fait partie.
  const withMenu = (thread: MailThreadSummary, row: React.ReactElement) => {
    if (isMobile || !account.canWrite) return row;
    const ids = checked.has(thread.id) ? [...checked] : [thread.id];
    const entries: Array<[MailAction, string, IconType]> = [
      label === "TRASH" ? ["untrash", "Restaurer", Inbox] : ["trash", "Supprimer", Trash2],
      label === "INBOX"
        ? ["archive", "Archiver", Archive]
        : ["inbox", "Remettre en boîte de réception", Inbox],
      thread.unread
        ? ["read", "Marquer comme lu", MailOpen]
        : ["unread", "Marquer comme non lu", Mail],
      thread.starred ? ["unstar", "Ne plus suivre", Star] : ["star", "Suivre", Star],
      label === "SPAM"
        ? ["unspam", "Ce n’est pas un spam", Inbox]
        : ["spam", "Signaler comme spam", AlertTriangle],
    ];
    return (
      <ContextMenu key={thread.id}>
        <ContextMenuTrigger asChild>{row}</ContextMenuTrigger>
        <ContextMenuContent className="w-64">
          <ContextMenuItem onSelect={() => open(thread)}>Ouvrir</ContextMenuItem>
          <ContextMenuItem onSelect={() => toggle(thread.id)}>
            {checked.has(thread.id) ? "Désélectionner" : "Sélectionner"}
          </ContextMenuItem>
          <ContextMenuSeparator />
          {entries.map(([action, title, EntryIcon]) => (
            <ContextMenuItem key={action} className="gap-2" onSelect={() => void act(action, ids)}>
              <EntryIcon className="size-4" /> {title}
            </ContextMenuItem>
          ))}
        </ContextMenuContent>
      </ContextMenu>
    );
  };

  const folders = (mobile: boolean) => {
    const go = (next: MailSearch) => {
      setDrawer(false);
      onSearch(next);
    };
    return (
      <FolderNav
        labels={allLabels}
        label={q ? null : label}
        category={tab}
        accounts={accounts}
        account={account}
        showCategories={mobile}
        onFolder={(id) => go({ label: id })}
        onCategory={(id) => go({ tab: id })}
        onAccount={switchAccount}
        onCompose={() => {
          setDrawer(false);
          newMessage();
        }}
      />
    );
  };

  // Libellés connus de la sélection : ceux du dossier affiché.
  const selectionLabels = label === "ALL" || q ? [] : [label];

  return (
    <div {...drop.bind} className="relative flex h-full min-h-0">
      <aside className="hidden w-60 shrink-0 md:block">{folders(false)}</aside>
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="w-72 p-0" aria-describedby={undefined}>
          <SheetTitle className="px-6 pt-4 text-xl">Gmail</SheetTitle>
          <div className="h-[calc(100%-3.5rem)] pb-4">{folders(true)}</div>
        </SheetContent>
      </Sheet>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {!account.canWrite && (
          <p className="bg-muted px-4 py-2 text-xs">
            Ce compte est connecté en lecture seule.{" "}
            <a href="/auth/gmail" className="font-semibold underline underline-offset-2">
              Reconnecter Gmail
            </a>{" "}
            pour trier et envoyer.
          </p>
        )}
        <form
          role="search"
          className="m-2 flex h-12 shrink-0 items-center gap-1 rounded-full bg-muted px-2 focus-within:ring-1 focus-within:ring-ring"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch({ label, q: typed.trim() || undefined });
          }}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full md:hidden"
            aria-label="Ouvrir les dossiers"
            onClick={() => setDrawer(true)}
          >
            <PanelLeft className="size-5" />
          </Button>
          <Search className="mx-2 hidden size-4 shrink-0 md:block" />
          <input
            ref={searchRef}
            type="search"
            aria-label="Rechercher dans les messages"
            placeholder="Rechercher dans les messages"
            className="min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm"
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
            className="rounded-full md:hidden"
            aria-label="Actualiser"
            onClick={() => void refresh()}
          >
            <RefreshCw className={cn("size-4", list.isFetching && "animate-spin")} />
          </Button>
          <AccountMenu accounts={accounts} current={account.id} onSelect={switchAccount}>
            <button
              type="button"
              className="rounded-full"
              aria-label={`Compte : ${account.address}`}
            >
              <AccountAvatar account={account} size={32} />
            </button>
          </AccountMenu>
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
          <>
            <div
              className={cn(
                "min-h-10 flex-wrap items-center gap-2 border-b border-border px-4",
                checked.size > 0 ? "flex" : "hidden md:flex",
              )}
            >
              {checked.size > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  aria-label="Annuler la sélection"
                  onClick={() => setChecked(new Set())}
                >
                  <X className="size-4" />
                </Button>
              )}
              {account.canWrite && (
                <Checkbox
                  aria-label="Tout sélectionner"
                  checked={checked.size > 0 && checked.size === Math.min(threads.length, 50)}
                  onCheckedChange={(value) =>
                    setChecked(new Set(value ? threads.slice(0, 50).map((t) => t.id) : []))
                  }
                />
              )}
              {checked.size > 0 ? (
                actions(
                  [...checked],
                  selectionLabels,
                  threads.some((t) => checked.has(t.id) && t.unread),
                )
              ) : (
                <Button
                  variant="ghost"
                  size="icon"
                  title="Actualiser"
                  aria-label="Actualiser"
                  onClick={() => void refresh()}
                >
                  <RefreshCw className={cn("size-4", list.isFetching && "animate-spin")} />
                </Button>
              )}
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                {checked.size > 0
                  ? `${checked.size} sélectionné(s)`
                  : threads.length > 0 && `${threads.length}${list.hasNextPage ? "+" : ""}`}
              </span>
            </div>
            {category && (
              <div role="tablist" className="hidden border-b border-border md:flex">
                {CATEGORIES.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    aria-selected={category === entry.id}
                    onClick={() => onSearch({ tab: entry.id })}
                    className={cn(
                      "flex h-12 max-w-56 flex-1 items-center gap-3 border-b-2 border-transparent px-4 text-sm hover:bg-muted",
                      category === entry.id && "border-primary font-semibold text-primary",
                    )}
                  >
                    <entry.icon className="size-4 shrink-0" />
                    <span className="truncate">{entry.name}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto pb-24 md:pb-0">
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
                {threads.map((thread) => {
                  const selected = checked.has(thread.id);
                  const star = account.canWrite && (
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
                          thread.starred ? "text-warning" : "text-muted-foreground opacity-50",
                        )}
                      />
                    </button>
                  );
                  return withMenu(
                    thread,
                    <li
                      key={thread.id}
                      {...touch(thread.id)}
                      className={cn(
                        "flex items-start gap-3 border-b border-border px-4 hover:bg-muted md:items-center",
                        thread.unread ? "font-semibold" : "bg-muted/40",
                        selected && "bg-primary/10",
                      )}
                    >
                      {/* Téléphone : toucher la pastille sélectionne, comme dans Gmail. */}
                      <button
                        type="button"
                        className="mt-3 shrink-0 md:hidden"
                        aria-label={`Sélectionner ${thread.subject}`}
                        aria-pressed={selected}
                        disabled={!account.canWrite}
                        onClick={() => toggle(thread.id)}
                      >
                        {selected ? (
                          <span className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground">
                            ✓
                          </span>
                        ) : (
                          <SenderAvatar
                            name={thread.participants}
                            person={thread.sender.person}
                            domain={thread.sender.domain}
                            photo={photos.data?.contacts[thread.sender.email.toLowerCase()]}
                          />
                        )}
                      </button>
                      {account.canWrite && (
                        <div className="hidden items-center gap-2 md:flex">
                          <Checkbox
                            aria-label={`Sélectionner ${thread.subject}`}
                            checked={selected}
                            onCheckedChange={() => toggle(thread.id)}
                          />
                          {star}
                        </div>
                      )}
                      <div className="hidden shrink-0 md:block">
                        <SenderAvatar
                          name={thread.participants}
                          person={thread.sender.person}
                          domain={thread.sender.domain}
                          photo={photos.data?.contacts[thread.sender.email.toLowerCase()]}
                          size={24}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => open(thread)}
                        className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-3 text-left text-sm md:grid-cols-[11rem_minmax(0,1fr)_auto] md:py-2"
                      >
                        <span className="truncate">
                          {thread.unread && <span className="sr-only">Non lu : </span>}
                          {thread.participants}
                          {thread.count > 1 && (
                            <span className="ml-1 text-xs text-muted-foreground">
                              {thread.count}
                            </span>
                          )}
                        </span>
                        <span className="col-span-2 row-start-2 truncate md:col-span-1 md:col-start-2 md:row-start-1">
                          {thread.draft && <span className="mr-1 text-destructive">Brouillon</span>}
                          {thread.subject}
                          <span className="hidden font-normal text-muted-foreground md:inline">
                            {" "}
                            - {thread.snippet}
                          </span>
                        </span>
                        <span className="col-span-2 truncate font-normal text-muted-foreground md:hidden">
                          {thread.snippet}
                        </span>
                        <time className="col-start-2 row-start-1 text-xs tabular-nums md:col-start-3">
                          {listDate(thread.date)}
                        </time>
                      </button>
                      <div className="self-end pb-2 md:hidden">{star}</div>
                    </li>,
                  );
                })}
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
          </>
        )}
      </div>

      {account.canWrite && !threadId && (
        <Button
          className="absolute right-4 bottom-4 h-14 rounded-2xl px-6 shadow-lg md:hidden"
          onClick={newMessage}
        >
          <Pencil className="size-5" /> Nouveau message
        </Button>
      )}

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
