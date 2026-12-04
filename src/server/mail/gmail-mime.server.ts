// src/server/mail/gmail-mime.server.ts
// Décodage des messages Gmail (format=full) : arbre MIME, jeux de caractères,
// images intégrées, nettoyage du HTML. Fonctions pures, sans réseau.

import sanitizeHtml from "sanitize-html";
import type { MailAddress } from "@shared/types/mail-types";

export type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailPart[];
};

export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
};

export function header(part: GmailPart | undefined, name: string): string {
  const wanted = name.toLowerCase();
  const found = part?.headers?.find((item) => item.name.toLowerCase() === wanted);
  return found ? decodeWords(found.value) : "";
}

function decodeBytes(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes); // jeu de caractères inconnu
  }
}

/** En-têtes RFC 2047 : =?charset?B|Q?...?= */
export function decodeWords(value: string): string {
  return value
    .replace(/(\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (_, charset, kind, text) => {
      const bytes =
        kind.toLowerCase() === "b"
          ? Buffer.from(text, "base64")
          : Buffer.from(
              (text as string)
                .replace(/_/g, " ")
                .replace(/=([\da-f]{2})/gi, (__, hex) => String.fromCharCode(parseInt(hex, 16))),
              "latin1",
            );
      return decodeBytes(bytes, charset);
    });
}

export function parseAddressList(value: string): MailAddress[] {
  // Découpe aux virgules hors guillemets et hors chevrons.
  const items = value.match(/(?:"(?:\\.|[^"])*"|<[^>]*>|[^,"<])+/g) ?? [];
  return items
    .map((item) => {
      const match = item.match(/^(.*?)<([^<>]*)>\s*$/);
      if (!match) return { name: "", email: item.trim() };
      return {
        name: match[1]!.trim().replace(/^"|"$/g, "").replace(/\\(.)/g, "$1"),
        email: match[2]!.trim(),
      };
    })
    .filter((address) => address.email);
}

export function formatAddress({ name, email }: MailAddress): string {
  return name ? `"${name.replace(/["\\]/g, "\\$&")}" <${email}>` : email;
}

export type ParsedAttachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  contentId: string;
  data?: string;
};

export type ParsedBody = {
  html: GmailPart[];
  text: GmailPart[];
  attachments: ParsedAttachment[];
};

export function walkParts(root: GmailPart | undefined): ParsedBody {
  const out: ParsedBody = { html: [], text: [], attachments: [] };
  const visit = (part: GmailPart) => {
    const mime = (part.mimeType ?? "").toLowerCase();
    if (part.parts?.length) {
      part.parts.forEach(visit);
      return;
    }
    const disposition = header(part, "Content-Disposition").toLowerCase();
    const contentId = header(part, "Content-ID").replace(/^<|>$/g, "");
    const isFile = Boolean(part.filename) || disposition.startsWith("attachment");
    if (!isFile && mime === "text/html") out.html.push(part);
    else if (!isFile && mime === "text/plain") out.text.push(part);
    else if (isFile || contentId) {
      const id = part.body?.attachmentId ?? "";
      out.attachments.push({
        id,
        name: part.filename ? decodeWords(part.filename) : contentId || "piece-jointe",
        mime: mime || "application/octet-stream",
        size: part.body?.size ?? 0,
        contentId,
        ...(part.body?.data ? { data: part.body.data } : {}),
      });
    }
  };
  if (root) visit(root);
  return out;
}

/** Gmail a déjà retiré le quoted-printable / base64 ; reste le jeu de caractères. */
export function decodePartText(part: GmailPart, data: string): string {
  const charset = /charset\s*=\s*"?([\w.:-]+)/i.exec(header(part, "Content-Type"))?.[1] ?? "utf-8";
  return decodeBytes(Buffer.from(data, "base64url"), charset);
}

const INLINE_IMAGE = /^image\/(png|jpe?g|gif|webp|bmp)$/;

export function cleanHtml(
  html: string,
  inlineImages: Map<string, { mime: string; data: string }>,
): { html: string; hasRemoteImages: boolean } {
  let hasRemoteImages = /url\(\s*['"]?\s*(https?:)?\/\//i.test(html);
  const cleaned = sanitizeHtml(html, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      "img",
      "style",
      "center",
      "font",
      "del",
      "ins",
    ],
    // <style> est sans danger ici : rendu dans un cadre sans script ni réseau.
    allowVulnerableTags: true,
    allowedAttributes: {
      "*": [
        "style",
        "class",
        "id",
        "width",
        "height",
        "align",
        "valign",
        "bgcolor",
        "color",
        "border",
        "cellpadding",
        "cellspacing",
        "colspan",
        "rowspan",
        "dir",
        "title",
        "role",
      ],
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt"],
      font: ["face", "size", "color"],
      style: ["type", "media"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https", "data"] },
    nonTextTags: ["script", "textarea", "option", "noscript", "title"],
    parseStyleAttributes: false,
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer" }),
      img: (tagName, attribs) => {
        let src = (attribs.src ?? "").trim();
        if (/^cid:/i.test(src)) {
          const image = inlineImages.get(decodeURIComponentSafe(src.slice(4)));
          src = image
            ? `data:${image.mime};base64,${Buffer.from(image.data, "base64url").toString("base64")}`
            : "";
        } else if (/^(https?:)?\/\//i.test(src)) {
          hasRemoteImages = true;
          if (src.startsWith("//")) src = `https:${src}`;
        }
        return { tagName, attribs: { ...attribs, src } };
      },
    },
  });
  return { html: cleaned, hasRemoteImages };
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isInlineImage(mime: string): boolean {
  return INLINE_IMAGE.test(mime);
}

export function htmlToText(html: string): string {
  return sanitizeHtml(
    html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(div|p|li|tr|h[1-6])>/gi, "$&\n"),
    { allowedTags: [], allowedAttributes: {} },
  )
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Lien de désabonnement annoncé par l'expéditeur (https ou mailto uniquement). */
export function unsubscribeUrl(value: string): string | null {
  const links = [...value.matchAll(/<([^>]+)>/g)].map((match) => match[1]!.trim());
  return (
    links.find((link) => /^https:\/\//i.test(link)) ??
    links.find((link) => /^mailto:/i.test(link)) ??
    null
  );
}
