// src/shared/domain/attachments.ts
//
// Images et PDF joints à l'assistant et à l'Agent IA : le format est lu dans le
// contenu (jamais d'après le nom), les tailles sont les mêmes au navigateur et au serveur.

import { z } from "zod";

export const MAX_IMAGE_BYTES = 3_500_000;
export const MAX_PDF_BYTES = 5_000_000;
export const MAX_ATTACHMENTS_BYTES = 8_000_000;

export type MediaType = "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "application/pdf";

const SIGNATURES: [RegExp, MediaType][] = [
  [/^\x89PNG\r\n/, "image/png"],
  [/^\xff\xd8\xff/, "image/jpeg"],
  [/^GIF8[79]a/, "image/gif"],
  [/^RIFF[\s\S]{4}WEBP/, "image/webp"],
  [/^%PDF-/, "application/pdf"],
];

/** Format d'un contenu base64 ; null : ni image lisible ni PDF. */
export function sniffMediaType(base64: string): MediaType | null {
  if (base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return null;
  const head = atob(base64.slice(0, 16));
  return SIGNATURES.find(([signature]) => signature.test(head))?.[1] ?? null;
}

export function base64Bytes(base64: string): number {
  return (base64.length / 4) * 3 - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
}

export function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

/** Format d'un fichier choisi, lu sur ses premiers octets. */
export async function fileMediaType(file: Blob): Promise<MediaType | null> {
  return sniffMediaType(toBase64(await file.slice(0, 12).arrayBuffer()));
}

const mo = (bytes: number) => `${String(bytes / 1_000_000).replace(".", ",")} Mo`;

/** Pourquoi cette image ou ce PDF est trop lourd ; `already` : octets déjà joints. */
export function sizeRefusal(type: MediaType, bytes: number, already: number): string | null {
  const max = type === "application/pdf" ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (bytes > max) {
    return `${type === "application/pdf" ? "PDF" : "image"} limité à ${mo(max)}`;
  }
  return already + bytes > MAX_ATTACHMENTS_BYTES
    ? `pièces jointes limitées à ${mo(MAX_ATTACHMENTS_BYTES)} au total`
    : null;
}

/** Fichiers d'une demande : texte, ou image / PDF en base64. */
export function attachedFilesSchema(maxTextChars: number, maxFiles = 5) {
  return z
    .array(
      z.object({
        name: z.string().max(200),
        content: z.string().max(Math.ceil(MAX_PDF_BYTES / 3) * 4),
        encoding: z.literal("base64").optional(),
      }),
    )
    .max(maxFiles)
    .superRefine((files, ctx) => {
      let total = 0;
      for (const file of files) {
        const type = file.encoding ? sniffMediaType(file.content) : null;
        if (!type) {
          if (file.content.length > maxTextChars) {
            ctx.addIssue({ code: "custom", message: "Fichier trop long." });
          }
          continue;
        }
        const bytes = base64Bytes(file.content);
        const refusal = sizeRefusal(type, bytes, total);
        if (refusal) ctx.addIssue({ code: "custom", message: refusal });
        total += bytes;
      }
    });
}
