// src/shared/types/mail-types.ts
// Ce que le serveur Gmail renvoie à l'écran. L'écran ne fait qu'afficher.

/** Onglets de la boîte de réception, comme dans Gmail. */
export const MAIL_CATEGORIES = ["primary", "promotions", "social", "updates"] as const;
export type MailCategory = (typeof MAIL_CATEGORIES)[number];

export type MailAddress = { name: string; email: string };

export type MailPhotos = {
  me: string | null;
  contacts: Record<string, string>;
  /** Google refuse la lecture des contacts (API ou droit manquant). */
  contactsBlocked: boolean;
};

export type MailSender = MailAddress & {
  person: boolean;
  /** Domaine dont on peut chercher le logo (entreprises seulement). */
  domain: string | null;
};

export type MailAccountSummary = {
  id: string;
  address: string;
  status: string;
  /** false : compte connecté avant l'ajout des actions, à reconnecter. */
  canWrite: boolean;
};

export type MailLabel = {
  id: string;
  name: string;
  kind: "system" | "user";
  unread: number;
};

export type MailThreadSummary = {
  id: string;
  participants: string;
  sender: MailSender;
  subject: string;
  snippet: string;
  date: string;
  count: number;
  unread: boolean;
  starred: boolean;
  draft: boolean;
};

export type MailThreadPage = { threads: MailThreadSummary[]; nextPageToken: string | null };

export type MailAttachment = { id: string; name: string; mime: string; size: number };

export type MailDraftFields = {
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
};

export type MailMessage = {
  id: string;
  from: MailSender;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
  date: string;
  snippet: string;
  unread: boolean;
  starred: boolean;
  /** HTML nettoyé (images intégrées incluses), ou null pour un message en texte seul. */
  html: string | null;
  text: string;
  hasRemoteImages: boolean;
  attachments: MailAttachment[];
  unsubscribeUrl: string | null;
  /** Brouillon Gmail : champs à rouvrir dans l'éditeur. */
  draft: (MailDraftFields & { draftId: string }) | null;
  /** Champs préremplis, calculés par le serveur. */
  reply: MailDraftFields;
  replyAll: MailDraftFields;
  forward: MailDraftFields;
};

export type MailThread = {
  id: string;
  subject: string;
  labelIds: string[];
  messages: MailMessage[];
};

export const MAIL_ACTIONS = [
  "read",
  "unread",
  "star",
  "unstar",
  "archive",
  "inbox",
  "trash",
  "untrash",
  "spam",
  "unspam",
  "addLabel",
  "removeLabel",
] as const;

export type MailAction = (typeof MAIL_ACTIONS)[number];

export type MailSendInput = MailDraftFields & {
  accountId: string;
  /** Message auquel on répond (garde le fil) ou qu'on transfère (reprend ses pièces jointes). */
  sourceMessageId?: string;
  mode?: "new" | "reply" | "forward";
  draftId?: string;
  attachments?: Array<{ name: string; mime: string; data: string }>;
};
