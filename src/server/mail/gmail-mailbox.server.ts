// src/server/mail/gmail-mailbox.server.ts
// API de la boîte mail : libellés, fils, lecture, pièces jointes, actions, envoi.
// Rien n'est copié en base : tout est lu et écrit directement chez Gmail.

import { and, eq } from "drizzle-orm";
import MailComposer from "nodemailer/lib/mail-composer";

import { mailAccounts } from "../db/auth-schema";
import { getCurrentUser } from "../auth/session.server";
import { isSameOriginRequest, readLimitedBody } from "../http/web.server";
import { withUser } from "../db/with-user.server";
import { getAccessToken, GMAIL_SCOPE, json } from "./gmail.server";
import { loadPhotos, senderKind } from "./mail-people.server";
import { askMailAi, buildMailPrompt, type MailAiTask } from "./mail-ai.server";
import { consumeMailSendQuota, parseMailSendInput } from "./mail-send.server";
import {
  cleanHtml,
  decodePartText,
  formatAddress,
  header,
  htmlToText,
  isInlineImage,
  parseAddressList,
  unsubscribeUrl,
  walkParts,
  type GmailMessage,
  type GmailPart,
} from "./gmail-mime.server";
import {
  MAIL_ACTIONS,
  MAIL_CATEGORIES,
  type MailCategory,
  type MailAction,
  type MailAddress,
  type MailDraftFields,
  type MailLabel,
  type MailMessage,
  type MailSendInput,
  type MailThread,
  type MailThreadPage,
  type MailThreadSummary,
} from "@shared/types/mail-types";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const GMAIL_ID = /^[\w-]{1,1024}$/;
const MAX_SEND_BYTES = 12 * 1024 * 1024;
const MAX_INLINE_BYTES = 8 * 1024 * 1024;

export class MailError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type Gmail = {
  accountId: string;
  address: string;
  canWrite: boolean;
  token: string;
  call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T>;
};

export async function openGmail(userId: string, accountId: string | null): Promise<Gmail> {
  if (accountId && !UUID.test(accountId)) {
    throw new MailError("Identifiant de compte Gmail invalide.", 400);
  }
  const conditions = [
    eq(mailAccounts.userId, userId),
    eq(mailAccounts.provider, "gmail"),
    eq(mailAccounts.status, "connected"),
  ];
  if (accountId) conditions.push(eq(mailAccounts.id, accountId));
  const [account] = await withUser(userId, (tx) =>
    tx
      .select()
      .from(mailAccounts)
      .where(and(...conditions))
      .limit(1),
  );
  if (!account) throw new MailError("Aucun compte Gmail connecté.", 404);

  const expired = "L’autorisation Gmail a expiré. Reconnectez le compte.";
  let token: string;
  try {
    token = await getAccessToken(userId, account);
  } catch (error) {
    if (error instanceof Error && error.message === "Google rejected the Gmail refresh token.") {
      throw new MailError(expired, 401);
    }
    throw new MailError("Impossible de renouveler l’accès Gmail.", 502);
  }

  return {
    accountId: account.id,
    address: account.address,
    canWrite: account.scopes.includes(GMAIL_SCOPE),
    token,
    async call<T>(path: string, init: { method?: string; body?: unknown } = {}) {
      let response: Response;
      for (let attempt = 0; ; attempt++) {
        try {
          response = await fetch(`${API}${path}`, {
            method: init.method ?? "GET",
            headers: {
              authorization: `Bearer ${token}`,
              ...(init.body ? { "content-type": "application/json" } : {}),
            },
            ...(init.body ? { body: JSON.stringify(init.body) } : {}),
            signal: AbortSignal.timeout(20_000),
          });
        } catch {
          throw new MailError("Gmail ne répond pas. Réessayez.", 502);
        }
        // Quota par seconde : une seule nouvelle tentative, sur les lectures.
        if (response.status !== 429 || attempt > 0 || (init.method ?? "GET") !== "GET") break;
        await new Promise((resolve) => setTimeout(resolve, 1100));
      }
      if (response.status === 401) {
        await withUser(userId, (tx) =>
          tx
            .update(mailAccounts)
            .set({ status: "reauth_required" })
            .where(and(eq(mailAccounts.id, account.id), eq(mailAccounts.userId, userId))),
        );
        throw new MailError(expired, 401);
      }
      if (response.status === 404) throw new MailError("Introuvable dans Gmail.", 404);
      if (response.status === 429) {
        throw new MailError("Gmail limite les demandes. Réessayez dans une minute.", 429);
      }
      if (!response.ok) {
        console.error("Gmail API error", response.status);
        throw new MailError(
          response.status === 403
            ? "Gmail refuse l’accès. Reconnectez le compte et vérifiez que l’API Gmail est activée."
            : "Gmail a refusé la demande.",
          response.status === 403 ? 403 : 502,
        );
      }
      return (response.status === 204 ? {} : await response.json()) as T;
    },
  };
}

async function inBatches<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += 10) {
    results.push(...(await Promise.all(items.slice(i, i + 10).map(run))));
  }
  return results;
}

function gmailId(value: unknown, label = "Identifiant"): string {
  if (typeof value !== "string" || !GMAIL_ID.test(value)) {
    throw new MailError(`${label} invalide.`, 400);
  }
  return value;
}

// ---------- Libellés ----------

const SYSTEM_LABELS: Array<[id: string, name: string]> = [
  ["INBOX", "Boîte de réception"],
  ["STARRED", "Suivis"],
  ["IMPORTANT", "Importants"],
  ["SENT", "Envoyés"],
  ["DRAFT", "Brouillons"],
  ["ALL", "Tous les messages"],
  ["SPAM", "Spam"],
  ["TRASH", "Corbeille"],
];

async function listLabels(gmail: Gmail): Promise<MailLabel[]> {
  const { labels = [] } = await gmail.call<{
    labels?: Array<{ id: string; name: string; type?: string }>;
  }>("/labels");
  const user = labels
    .filter((label) => label.type === "user")
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  // Le compteur demande un appel par libellé : limité aux plus utiles.
  const counted = ["INBOX", "SPAM", "DRAFT", ...user.slice(0, 30).map((label) => label.id)];
  const counts = new Map(
    await inBatches(counted, async (id) => {
      const detail = await gmail.call<{ threadsUnread?: number; threadsTotal?: number }>(
        `/labels/${encodeURIComponent(id)}`,
      );
      const value = id === "DRAFT" ? detail.threadsTotal : detail.threadsUnread;
      return [id, value ?? 0] as const;
    }),
  );
  return [
    ...SYSTEM_LABELS.map(([id, name]) => ({
      id,
      name,
      kind: "system" as const,
      unread: counts.get(id) ?? 0,
    })),
    ...user.map((label) => ({
      id: label.id,
      name: label.name,
      kind: "user" as const,
      unread: counts.get(label.id) ?? 0,
    })),
  ];
}

// ---------- Liste des fils ----------

function messageDate(message: GmailMessage): string {
  const value = Number(message.internalDate);
  return new Date(Number.isFinite(value) ? value : 0).toISOString();
}

function summarize(id: string, messages: GmailMessage[], me: string): MailThreadSummary {
  const last = messages[messages.length - 1]!;
  const names = new Set<string>();
  for (const message of messages) {
    const from = parseAddressList(header(message.payload, "From"))[0];
    if (!from) continue;
    names.add(
      from.email.toLowerCase() === me.toLowerCase()
        ? "moi"
        : from.name || from.email.split("@")[0]!,
    );
  }
  const senders = messages.flatMap((message) =>
    parseAddressList(header(message.payload, "From")).slice(0, 1),
  );
  const sender = [...senders]
    .reverse()
    .find((from) => from.email.toLowerCase() !== me.toLowerCase()) ??
    senders[0] ?? { name: "", email: "" };
  const has = (label: string) => messages.some((message) => message.labelIds?.includes(label));
  return {
    id,
    participants: [...names].join(", "),
    sender: senderKind(sender),
    subject: header(messages[0]!.payload, "Subject") || "(Sans objet)",
    snippet: htmlToText(last.snippet ?? "").replace(/&#39;/g, "'"),
    date: messageDate(last),
    count: messages.length,
    unread: has("UNREAD"),
    starred: has("STARRED"),
    draft: has("DRAFT"),
  };
}

async function listThreads(gmail: Gmail, params: URLSearchParams): Promise<MailThreadPage> {
  const label = params.get("label") || "INBOX";
  const q = (params.get("q") ?? "").trim().slice(0, 500);
  const pageToken = params.get("pageToken");
  const search = new URLSearchParams({ maxResults: "25" });
  // Comme Gmail : une recherche porte sur tous les messages, pas sur le dossier ouvert.
  if (q) search.set("q", q);
  else if (label !== "ALL") search.set("labelIds", gmailId(label, "Libellé"));
  const category = params.get("category") as MailCategory | null;
  if (!q && label === "INBOX" && category && MAIL_CATEGORIES.includes(category)) {
    search.set("q", `category:${category}`);
  }
  if (pageToken) search.set("pageToken", gmailId(pageToken, "Page"));
  const listed = await gmail.call<{ threads?: Array<{ id: string }>; nextPageToken?: string }>(
    `/threads?${search}`,
  );
  const threads = await inBatches(listed.threads ?? [], async ({ id }) => {
    const detail = await gmail.call<{ messages?: GmailMessage[] }>(
      `/threads/${gmailId(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
    );
    return detail.messages?.length ? summarize(id, detail.messages, gmail.address) : null;
  });
  return {
    threads: threads.filter((thread): thread is MailThreadSummary => thread !== null),
    nextPageToken: listed.nextPageToken ?? null,
  };
}

// ---------- Lecture d'un fil ----------

async function partData(gmail: Gmail, messageId: string, part: GmailPart): Promise<string> {
  if (part.body?.data) return part.body.data;
  if (!part.body?.attachmentId) return "";
  return attachmentData(gmail, messageId, part.body.attachmentId);
}

async function attachmentData(gmail: Gmail, messageId: string, id: string): Promise<string> {
  const result = await gmail.call<{ data?: string }>(
    `/messages/${gmailId(messageId)}/attachments/${gmailId(id, "Pièce jointe")}`,
  );
  return result.data ?? "";
}

async function readBody(gmail: Gmail, message: GmailMessage) {
  const parsed = walkParts(message.payload);
  const join = async (parts: GmailPart[]) =>
    (
      await Promise.all(
        parts.map(async (part) => decodePartText(part, await partData(gmail, message.id, part))),
      )
    ).join("\n");
  const rawHtml = await join(parsed.html);
  const plain = await join(parsed.text);

  const inline = new Map<string, { mime: string; data: string }>();
  const used = new Set<string>();
  let inlineBytes = 0;
  for (const file of parsed.attachments) {
    if (!file.contentId || !isInlineImage(file.mime)) continue;
    if (!rawHtml.includes(`cid:${file.contentId}`)) continue;
    if (inlineBytes + file.size > MAX_INLINE_BYTES) continue;
    inlineBytes += file.size;
    const data = file.data ?? (await attachmentData(gmail, message.id, file.id));
    inline.set(file.contentId, { mime: file.mime, data });
    used.add(file.contentId);
  }
  const clean = rawHtml ? cleanHtml(rawHtml, inline) : null;
  return {
    html: clean?.html ?? null,
    hasRemoteImages: clean?.hasRemoteImages ?? false,
    text: (plain || htmlToText(rawHtml)).trim(),
    attachments: parsed.attachments.filter((file) => file.id && !used.has(file.contentId)),
  };
}

function prefixed(prefix: "Re" | "Fwd", subject: string): string {
  const pattern = prefix === "Re" ? /^re\s*:/i : /^(fwd?|tr)\s*:/i;
  return pattern.test(subject) ? subject : `${prefix}: ${subject}`;
}

function quoteDate(iso: string, timeZone: string): string {
  const options = { dateStyle: "long", timeStyle: "short" } as const;
  try {
    return new Date(iso).toLocaleString("fr-FR", { ...options, timeZone });
  } catch {
    return new Date(iso).toLocaleString("fr-FR", { ...options, timeZone: "Europe/Paris" });
  }
}

function replyFields(message: GmailMessage, me: string, text: string, timeZone: string) {
  const part = message.payload;
  const from = parseAddressList(header(part, "Reply-To") || header(part, "From"));
  const to = parseAddressList(header(part, "To"));
  const cc = parseAddressList(header(part, "Cc"));
  const isMine = (address: MailAddress) => address.email.toLowerCase() === me.toLowerCase();
  // Répondre à son propre message = écrire à nouveau aux mêmes destinataires.
  const primary = from.every(isMine) ? to : from;
  const known = new Set(primary.map((address) => address.email.toLowerCase()));
  const others = (list: MailAddress[]) =>
    list.filter((address) => !isMine(address) && !known.has(address.email.toLowerCase()));
  const join = (list: MailAddress[]) => list.map(formatAddress).join(", ");
  const subject = header(part, "Subject") || "(Sans objet)";
  const when = quoteDate(messageDate(message), timeZone);
  const quoted = text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const reply: MailDraftFields = {
    to: join(primary),
    cc: "",
    bcc: "",
    subject: prefixed("Re", subject),
    body: `\n\nLe ${when}, ${header(part, "From")} a écrit :\n${quoted}`,
  };
  return {
    reply,
    replyAll: { ...reply, cc: join(others([...to, ...cc])) },
    forward: {
      to: "",
      cc: "",
      bcc: "",
      subject: prefixed("Fwd", subject),
      body: `\n\n---------- Message transféré ----------\nDe : ${header(part, "From")}\nDate : ${when}\nObjet : ${subject}\nÀ : ${header(part, "To")}\n\n${text}`,
    },
  };
}

async function toMessage(
  gmail: Gmail,
  message: GmailMessage,
  draftIds: Map<string, string>,
  timeZone: string,
): Promise<MailMessage> {
  const body = await readBody(gmail, message);
  const part = message.payload;
  const draftId = draftIds.get(message.id);
  return {
    id: message.id,
    from: senderKind(parseAddressList(header(part, "From"))[0] ?? { name: "", email: "" }),
    to: parseAddressList(header(part, "To")),
    cc: parseAddressList(header(part, "Cc")),
    subject: header(part, "Subject") || "(Sans objet)",
    date: messageDate(message),
    snippet: htmlToText(message.snippet ?? "").replace(/&#39;/g, "'"),
    unread: message.labelIds?.includes("UNREAD") ?? false,
    starred: message.labelIds?.includes("STARRED") ?? false,
    html: body.html,
    text: body.text,
    hasRemoteImages: body.hasRemoteImages,
    attachments: body.attachments.map(({ id, name, mime, size }) => ({ id, name, mime, size })),
    unsubscribeUrl: unsubscribeUrl(header(part, "List-Unsubscribe")),
    draft: draftId
      ? {
          draftId,
          to: header(part, "To"),
          cc: header(part, "Cc"),
          bcc: header(part, "Bcc"),
          subject: header(part, "Subject"),
          body: body.text,
        }
      : null,
    ...replyFields(message, gmail.address, body.text, timeZone),
  };
}

async function readThread(gmail: Gmail, id: string, timeZone: string): Promise<MailThread> {
  const detail = await gmail.call<{ messages?: GmailMessage[] }>(
    `/threads/${gmailId(id, "Fil")}?format=full`,
  );
  const messages = detail.messages ?? [];
  if (!messages.length) throw new MailError("Conversation vide.", 404);
  const draftIds = new Map<string, string>();
  if (gmail.canWrite && messages.some((message) => message.labelIds?.includes("DRAFT"))) {
    const { drafts = [] } = await gmail.call<{
      drafts?: Array<{ id: string; message: { id: string } }>;
    }>("/drafts?maxResults=500");
    for (const draft of drafts) draftIds.set(draft.message.id, draft.id);
  }
  return {
    id,
    subject: header(messages[0]!.payload, "Subject") || "(Sans objet)",
    labelIds: [...new Set(messages.flatMap((message) => message.labelIds ?? []))],
    messages: await inBatches(messages, (message) => toMessage(gmail, message, draftIds, timeZone)),
  };
}

// ---------- IA ----------

async function assist(
  userId: string,
  gmail: Gmail,
  input: Record<string, unknown>,
  signal: AbortSignal,
) {
  const task = input.task as MailAiTask;
  if (task !== "summary" && task !== "reply") throw new MailError("Demande inconnue.", 400);
  const thread = await readThread(gmail, String(input.threadId ?? ""), "Europe/Paris");
  const transcript = thread.messages
    .filter((message) => !message.draft)
    .map((m) => `De : ${formatAddress(m.from)}\nDate : ${m.date}\nObjet : ${m.subject}\n${m.text}`)
    .join("\n\n---\n\n");
  const result = await askMailAi(userId, buildMailPrompt(task, gmail.address, transcript), signal);
  if ("error" in result) throw new MailError(result.error, result.status);
  return result;
}

// ---------- Actions ----------

const LABEL_CHANGES: Partial<Record<MailAction, { add?: string[]; remove?: string[] }>> = {
  read: { remove: ["UNREAD"] },
  unread: { add: ["UNREAD"] },
  star: { add: ["STARRED"] },
  unstar: { remove: ["STARRED"] },
  archive: { remove: ["INBOX"] },
  inbox: { add: ["INBOX"] },
  spam: { add: ["SPAM"], remove: ["INBOX"] },
  unspam: { add: ["INBOX"], remove: ["SPAM"] },
};

function requireWrite(gmail: Gmail) {
  if (!gmail.canWrite) {
    throw new MailError("Reconnectez Gmail pour autoriser les actions et l’envoi.", 403);
  }
}

async function applyAction(gmail: Gmail, input: Record<string, unknown>) {
  requireWrite(gmail);
  const action = input.action as MailAction;
  if (!MAIL_ACTIONS.includes(action)) throw new MailError("Action inconnue.", 400);
  const ids = Array.isArray(input.threadIds) ? input.threadIds : [];
  if (!ids.length || ids.length > 50) throw new MailError("Sélection invalide.", 400);
  const threadIds = ids.map((id) => gmailId(id, "Fil"));
  let change = LABEL_CHANGES[action];
  if (action === "addLabel" || action === "removeLabel") {
    const label = gmailId(input.labelId, "Libellé");
    change = action === "addLabel" ? { add: [label] } : { remove: [label] };
  }
  await inBatches(threadIds, (id) =>
    action === "trash" || action === "untrash"
      ? gmail.call(`/threads/${id}/${action}`, { method: "POST" })
      : gmail.call(`/threads/${id}/modify`, {
          method: "POST",
          body: { addLabelIds: change?.add ?? [], removeLabelIds: change?.remove ?? [] },
        }),
  );
  return { ok: true };
}

// ---------- Envoi et brouillons ----------

function recipients(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length > 5000 || /[\r\n]/.test(value)) {
    throw new MailError(`Champ « ${label} » invalide.`, 400);
  }
  const bad = parseAddressList(value).find(
    (address) => !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address.email),
  );
  if (bad) throw new MailError(`Adresse invalide dans « ${label} » : ${bad.email}`, 400);
  return value.trim();
}

export async function buildRawMessage(options: ConstructorParameters<typeof MailComposer>[0]) {
  const node = new MailComposer({
    ...options,
    // Jamais de lecture de fichier ou d'URL à partir d'une saisie.
    disableFileAccess: true,
    disableUrlAccess: true,
  }).compile();
  node.keepBcc = true; // Gmail lit les destinataires cachés dans le message brut.
  return (await node.build()).toString("base64url");
}

async function composeRaw(gmail: Gmail, input: MailSendInput, isDraft: boolean) {
  const to = recipients(input.to ?? "", "À");
  const cc = recipients(input.cc ?? "", "Cc");
  const bcc = recipients(input.bcc ?? "", "Cci");
  if (!isDraft && !to && !cc && !bcc) throw new MailError("Ajoutez un destinataire.", 400);
  const subject = String(input.subject ?? "")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 998);
  const text = String(input.body ?? "");
  const attachments: Array<{ filename: string; contentType: string; content: Buffer }> = (
    Array.isArray(input.attachments) ? input.attachments.slice(0, 20) : []
  ).map((file) => ({
    filename: String(file.name)
      .replace(/[\r\n]+/g, " ")
      .slice(0, 200),
    contentType: /^[\w.+-]+\/[\w.+-]+$/.test(file.mime) ? file.mime : "application/octet-stream",
    content: Buffer.from(String(file.data), "base64"),
  }));

  let threadId: string | undefined;
  let inReplyTo: string | undefined;
  let references: string | undefined;
  if (input.sourceMessageId) {
    const source = await gmail.call<GmailMessage>(
      `/messages/${gmailId(input.sourceMessageId, "Message")}?format=full`,
    );
    if (input.mode === "forward") {
      let total = 0;
      for (const file of walkParts(source.payload).attachments) {
        total += file.size;
        if (total > MAX_SEND_BYTES) {
          throw new MailError("Pièces jointes trop lourdes à transférer (12 Mo maximum).", 413);
        }
        const data = file.data ?? (await attachmentData(gmail, source.id, file.id));
        attachments.push({
          filename: file.name,
          contentType: file.mime,
          content: Buffer.from(data, "base64url"),
        });
      }
    } else if (input.mode === "reply") {
      threadId = source.threadId;
      inReplyTo = header(source.payload, "Message-ID") || undefined;
      references =
        [header(source.payload, "References"), inReplyTo].filter(Boolean).join(" ") || undefined;
    }
  }

  const raw = await buildRawMessage({
    from: gmail.address,
    to,
    cc,
    bcc,
    subject,
    text,
    attachments,
    inReplyTo,
    references,
  });
  return { raw, ...(threadId ? { threadId } : {}) };
}

function validSendInput(input: unknown): MailSendInput {
  const parsed = parseMailSendInput(input);
  if (!parsed) throw new MailError("Message mal formé.", 400);
  return parsed;
}

async function send(gmail: Gmail, input: MailSendInput) {
  requireWrite(gmail);
  const message = await composeRaw(gmail, input, false);
  await gmail.call("/messages/send", { method: "POST", body: message });
  // Le brouillon d'origine disparaît une fois le message parti.
  if (input.draftId) {
    await gmail.call(`/drafts/${gmailId(input.draftId, "Brouillon")}`, { method: "DELETE" });
  }
  return { ok: true };
}

async function saveDraft(gmail: Gmail, input: MailSendInput) {
  requireWrite(gmail);
  const message = await composeRaw(gmail, input, true);
  const path = input.draftId ? `/drafts/${gmailId(input.draftId, "Brouillon")}` : "/drafts";
  const saved = await gmail.call<{ id: string }>(path, {
    method: input.draftId ? "PUT" : "POST",
    body: { message },
  });
  return { draftId: saved.id };
}

// ---------- Pièces jointes ----------

async function download(gmail: Gmail, params: URLSearchParams): Promise<Response> {
  const data = await attachmentData(
    gmail,
    gmailId(params.get("messageId"), "Message"),
    gmailId(params.get("attachmentId"), "Pièce jointe"),
  );
  const name = (params.get("name") || "piece-jointe").slice(0, 200);
  // Toujours en téléchargement : un fichier reçu n'est jamais interprété sur notre domaine.
  return new Response(Buffer.from(data, "base64url"), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/'/g, "%27")}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

// ---------- Routage ----------

export async function handleMailboxRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const route = `${request.method} ${url.pathname.replace("/api/mail/", "")}`;
  const reads = ["GET photos", "GET labels", "GET threads", "GET thread", "GET attachment"];
  const writes = ["POST actions", "POST send", "POST drafts", "DELETE drafts", "POST ai"];
  if (!reads.includes(route) && !writes.includes(route)) return null;

  const isWrite = writes.includes(route);
  if (isWrite && !isSameOriginRequest(request)) {
    return json({ error: "Origine de requête invalide." }, 403);
  }
  const user = await getCurrentUser(request);
  if (!user) return json({ error: "Authentification requise." }, 401);
  if (route === "POST send") {
    const retryAfter = await consumeMailSendQuota(user.id);
    if (retryAfter !== null) {
      const response = json({ error: "Trop d'envois d'affilée. Réessayez dans un moment." }, 429);
      response.headers.set("Retry-After", String(retryAfter));
      return response;
    }
  }

  try {
    let input: Record<string, unknown> = {};
    if (isWrite && request.method === "POST") {
      const body = await readLimitedBody(request, Math.ceil(MAX_SEND_BYTES * 1.4));
      if (body === null) throw new MailError("Message trop lourd (12 Mo maximum).", 413);
      try {
        input = JSON.parse(body) as Record<string, unknown>;
      } catch {
        throw new MailError("Demande illisible.", 400);
      }
    }
    const accountId =
      url.searchParams.get("accountId") ??
      (typeof input.accountId === "string" ? input.accountId : null);
    const gmail = await openGmail(user.id, accountId);

    switch (route) {
      case "GET photos":
        return json(await loadPhotos(gmail.accountId, gmail.token));
      case "GET labels":
        return json({ labels: await listLabels(gmail) });
      case "GET threads":
        return json(await listThreads(gmail, url.searchParams));
      case "GET thread":
        return json(
          await readThread(
            gmail,
            url.searchParams.get("id") ?? "",
            url.searchParams.get("tz") ?? "",
          ),
        );
      case "POST ai":
        return json(await assist(user.id, gmail, input, request.signal));
      case "GET attachment":
        return await download(gmail, url.searchParams);
      case "POST actions":
        return json(await applyAction(gmail, input));
      case "POST send":
        return json(await send(gmail, validSendInput(input)));
      case "POST drafts":
        return json(await saveDraft(gmail, validSendInput(input)));
      default:
        requireWrite(gmail);
        await gmail.call(`/drafts/${gmailId(url.searchParams.get("draftId"), "Brouillon")}`, {
          method: "DELETE",
        });
        return json({ ok: true });
    }
  } catch (error) {
    if (error instanceof MailError) return json({ error: error.message }, error.status);
    console.error("Mailbox request failed", error instanceof Error ? error.name : "UnknownError");
    return json({ error: "Erreur inattendue avec Gmail." }, 500);
  }
}
