// src/shared/domain/attachments.test.ts

import { describe, expect, it } from "vitest";

import { agentRequestSchema } from "./agent";
import {
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  attachedFilesSchema,
  sniffMediaType,
  toBase64,
} from "./attachments";

const bytes = (head: string, size = 32) => {
  const data = new Uint8Array(size);
  data.set(Array.from(head, (c) => c.charCodeAt(0)));
  return toBase64(data.buffer);
};
const png = (size?: number) => bytes("\x89PNG\r\n\x1a\n", size);
const pdf = (size?: number) => bytes("%PDF-1.7", size);
const file = (content: string) => ({ name: "f", content, encoding: "base64" as const });

describe("pièces jointes", () => {
  it("reconnaît le format au contenu, pas au nom", () => {
    expect(sniffMediaType(png())).toBe("image/png");
    expect(sniffMediaType(bytes("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
    expect(sniffMediaType(bytes("GIF89a"))).toBe("image/gif");
    expect(sniffMediaType(bytes("RIFF\0\0\0\0WEBP"))).toBe("image/webp");
    expect(sniffMediaType(pdf())).toBe("application/pdf");
    expect(sniffMediaType(bytes("PK\x03\x04"))).toBeNull();
    expect(sniffMediaType("pas du base64 !")).toBeNull();
  });

  it("limite la taille de chaque image, de chaque PDF, du total et du texte", () => {
    const schema = attachedFilesSchema(100);
    expect(schema.safeParse([file(png(MAX_IMAGE_BYTES))]).success).toBe(true);
    expect(schema.safeParse([file(png(MAX_IMAGE_BYTES + 1))]).success).toBe(false);
    expect(schema.safeParse([file(pdf(MAX_PDF_BYTES))]).success).toBe(true);
    expect(schema.safeParse([file(pdf(MAX_PDF_BYTES + 1))]).success).toBe(false);
    expect(schema.safeParse([file(pdf(MAX_PDF_BYTES)), file(pdf(MAX_PDF_BYTES))]).success).toBe(
      false,
    );
    expect(schema.safeParse([file(bytes("PK", 200))]).success).toBe(false);
    expect(schema.safeParse([{ name: "a.txt", content: "x".repeat(101) }]).success).toBe(false);
  });

  it("l'agent accepte une image jointe", () => {
    const request = { instruction: "Analyse", history: [], found: 0, brand: "", model: "" };
    expect(agentRequestSchema.safeParse({ ...request, files: [file(png())] }).success).toBe(true);
  });
});
