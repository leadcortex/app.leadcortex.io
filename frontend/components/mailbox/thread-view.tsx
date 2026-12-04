// frontend/components/mailbox/thread-view.tsx
// Une conversation : messages repliables, corps isolé, pièces jointes, réponses.

import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAppStore } from "@/lib/state/store";
import { Button } from "@/components/ui/button";
import { FileKindIcon, getFileKind } from "@/components/ai-assistant/file-type-icons";
import { usePhotos } from "./account-menu";
import { SenderAvatar } from "./sender-avatar";
import { cn } from "@/lib/core/utils";
import type { MailAddress, MailMessage, MailThread } from "@shared/types/mail-types";
import type { ComposeState } from "./compose";
import { askAi } from "./mail-api";

const name = (address: MailAddress) => address.name || address.email;

const fullDate = (value: string) =>
  new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

const fileSize = (bytes: number) =>
  bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`
    : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

/**
 * Le HTML reçu vit dans un cadre sans script. La politique ci-dessous coupe tout
 * accès au réseau : les images distantes (pistage) ne partent que sur demande.
 */
export function emailDocument(html: string, remoteImages: boolean): string {
  const images = remoteImages ? "data: https:" : "data:";
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${images}">
<meta name="referrer" content="no-referrer"><base target="_blank">
<style>html,body{height:auto!important;margin:0;padding:0;background:#fff;color:#202124;font:14px/1.5 system-ui,sans-serif;overflow-wrap:break-word}
body{padding:12px}img{max-width:100%;height:auto}pre{white-space:pre-wrap}a{color:#1a63d0}
blockquote{margin:0 0 0 8px;padding-left:12px;border-left:2px solid #ddd}</style></head><body>${html}</body></html>`;
}

function HtmlBody({ html, remoteImages }: { html: string; remoteImages: boolean }) {
  const [height, setHeight] = useState(120);
  const observer = useRef<ResizeObserver | null>(null);
  return (
    <iframe
      title="Contenu du message"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={emailDocument(html, remoteImages)}
      className="w-full rounded-lg border border-border bg-white"
      style={{ height }}
      ref={(node) => {
        if (!node) observer.current?.disconnect();
      }}
      onLoad={(event) => {
        const page = event.currentTarget.contentDocument;
        const body = page?.body;
        if (!page || !body) return;
        const measure = () =>
          setHeight(Math.max(body.scrollHeight, page.documentElement.scrollHeight) + 4);
        // Les images arrivent après : on remesure à chacune.
        page.addEventListener("load", measure, true);
        measure();
        observer.current?.disconnect();
        observer.current = new ResizeObserver(measure);
        observer.current.observe(body);
      }}
    />
  );
}

function Message({
  accountId,
  message,
  open,
  onToggle,
  onCompose,
  canWrite,
  spam,
}: {
  spam: boolean;
  accountId: string;
  message: MailMessage;
  open: boolean;
  onToggle: () => void;
  onCompose: (state: ComposeState) => void;
  canWrite: boolean;
}) {
  const [remoteImages, setRemoteImages] = useState(!spam);
  const photos = usePhotos(accountId);
  const recipients = [...message.to, ...message.cc].map(name).join(", ");
  return (
    <article className="border-b border-border py-3">
      <div className="flex items-start gap-3">
        <SenderAvatar
          name={name(message.from)}
          person={message.from.person}
          photo={photos.data?.contacts[message.from.email.toLowerCase()]}
        />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="w-full text-left"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-sm font-semibold">
                {name(message.from)}
                {message.draft && <span className="ml-2 text-destructive">Brouillon</span>}
              </span>
              <time className="shrink-0 text-xs text-muted-foreground">
                {fullDate(message.date)}
              </time>
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {open ? `${message.from.email} · à ${recipients || "(personne)"}` : message.snippet}
            </p>
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-3 pt-3">
          {(message.unsubscribeUrl || (message.hasRemoteImages && !remoteImages)) && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {message.hasRemoteImages && !remoteImages && (
                <>
                  <span>Images distantes bloquées (elles servent souvent à vous pister).</span>
                  <Button size="sm" variant="outline" onClick={() => setRemoteImages(true)}>
                    Afficher les images
                  </Button>
                </>
              )}
              {message.unsubscribeUrl && (
                <a
                  href={message.unsubscribeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 hover:text-foreground"
                >
                  Se désabonner
                </a>
              )}
            </div>
          )}

          {message.html ? (
            <HtmlBody html={message.html} remoteImages={remoteImages} />
          ) : (
            <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>
          )}

          {message.attachments.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {message.attachments.map((file) => (
                <li key={file.id}>
                  <a
                    className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs hover:bg-muted"
                    href={`/api/mail/attachment?${new URLSearchParams({
                      accountId,
                      messageId: message.id,
                      attachmentId: file.id,
                      name: file.name,
                    })}`}
                    download={file.name}
                  >
                    <FileKindIcon kind={getFileKind(file.name)} name={file.name} size={24} />
                    <span className="max-w-48 truncate">{file.name}</span>
                    <span className="text-muted-foreground">{fileSize(file.size)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}

          {canWrite && (
            <div className="flex flex-wrap gap-2">
              {message.draft ? (
                <Button
                  size="sm"
                  onClick={() => {
                    const { draftId, ...fields } = message.draft!;
                    onCompose({ mode: "new", fields, draftId });
                  }}
                >
                  Reprendre le brouillon
                </Button>
              ) : (
                (
                  [
                    ["Répondre", "reply", message.reply],
                    ["Répondre à tous", "reply", message.replyAll],
                    ["Transférer", "forward", message.forward],
                  ] as const
                )
                  .filter(([label]) => label !== "Répondre à tous" || message.replyAll.cc)
                  .map(([label, mode, fields]) => (
                    <Button
                      key={label}
                      size="sm"
                      variant="outline"
                      onClick={() => onCompose({ mode, fields, sourceMessageId: message.id })}
                    >
                      {label}
                    </Button>
                  ))
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/** Fait le lien entre l’expéditeur et la liste de prospects. */
function SenderProspect({ sender }: { sender: MailAddress }) {
  const { leads, addLead } = useAppStore();
  const lead = leads.find((item) => item.email?.toLowerCase() === sender.email.toLowerCase());
  if (lead) {
    return (
      <Button asChild size="sm" variant="ghost">
        <Link to="/app/people/$id" params={{ id: lead.id }}>
          Voir la fiche de {lead.name}
        </Link>
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => {
        addLead({
          name: name(sender),
          email: sender.email,
          title: "",
          company: "",
          industry: "",
          location: "",
          status: "queued",
          score: null,
        });
        toast.success(`${name(sender)} ajouté aux prospects.`);
      }}
    >
      Ajouter {name(sender)} aux prospects
    </Button>
  );
}

export function ThreadView({
  accountId,
  me,
  thread,
  onCompose,
  canWrite,
  className,
}: {
  accountId: string;
  me: string;
  thread: MailThread;
  onCompose: (state: ComposeState) => void;
  canWrite: boolean;
  className?: string;
}) {
  // Comme Gmail : seuls le dernier message et les non lus arrivent dépliés.
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        thread.messages
          .filter((message, index) => message.unread || index === thread.messages.length - 1)
          .map((message) => message.id),
      ),
  );
  const [summary, setSummary] = useState("");
  const [thinking, setThinking] = useState<"summary" | "reply" | null>(null);
  const received = thread.messages.filter(
    (message) => !message.draft && message.from.email.toLowerCase() !== me.toLowerCase(),
  );
  const last = received.at(-1);

  const ask = async (task: "summary" | "reply") => {
    setThinking(task);
    try {
      const { text } = await askAi(accountId, thread.id, task);
      if (task === "summary") setSummary(text);
      else if (last) {
        onCompose({
          mode: "reply",
          sourceMessageId: last.id,
          fields: { ...last.reply, body: text + last.reply.body },
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "L’IA n’a pas répondu.");
    } finally {
      setThinking(null);
    }
  };

  return (
    <div className={cn("px-4 pb-8 lg:pr-8", className)}>
      <h2 className="py-3 text-xl font-semibold break-words">{thread.subject}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!!thinking}
          onClick={() => void ask("summary")}
        >
          {thinking === "summary" ? "Lecture…" : "Résumer avec l’IA"}
        </Button>
        {canWrite && last && (
          <Button
            size="sm"
            variant="outline"
            disabled={!!thinking}
            onClick={() => void ask("reply")}
          >
            {thinking === "reply" ? "Rédaction…" : "Proposer une réponse"}
          </Button>
        )}
        {last && <SenderProspect sender={last.from} />}
      </div>
      {summary && (
        <p role="status" className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">
          {summary}
        </p>
      )}
      {thread.messages.map((message) => (
        <Message
          key={message.id}
          accountId={accountId}
          message={message}
          canWrite={canWrite}
          onCompose={onCompose}
          spam={thread.labelIds.includes("SPAM")}
          open={open.has(message.id)}
          onToggle={() =>
            setOpen((current) => {
              const next = new Set(current);
              if (!next.delete(message.id)) next.add(message.id);
              return next;
            })
          }
        />
      ))}
    </div>
  );
}
