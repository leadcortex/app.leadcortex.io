// src/server/mail/mail-send.server.ts
// Validation et limite d'envoi pour la boîte mail (sans base ni Gmail : testable seul).

import { z } from "zod";

import type { MailSendInput } from "@shared/types/mail-types";
import {
  getRateLimitStorage,
  type BetterAuthRateLimitStorage,
} from "../security/rate-limit.server";

export const MAIL_SEND_RULE = { window: 60, max: 20 } as const;

const field = (max: number) => z.string().max(max).default("");
const optionalId = z
  .string()
  .regex(/^[\w-]{1,1024}$/)
  .nullish()
  .transform((value) => value ?? undefined);

// z.object (non strict) : les champs inconnus sont retirés, pas refusés.
const MailSendSchema = z.object({
  accountId: field(64),
  to: field(10_000),
  cc: field(10_000),
  bcc: field(10_000),
  subject: field(2_000),
  body: field(2_000_000),
  sourceMessageId: optionalId,
  draftId: optionalId,
  mode: z
    .enum(["new", "reply", "forward"])
    .nullish()
    .transform((value) => value ?? undefined),
  attachments: z
    .array(
      z.object({
        name: z.string().max(500),
        mime: z.string().max(255),
        data: z.string(),
      }),
    )
    .max(20)
    .optional(),
});

/** Renvoie l'entrée validée, ou null si elle est mal formée. */
export function parseMailSendInput(input: unknown): MailSendInput | null {
  const result = MailSendSchema.safeParse(input);
  return result.success ? result.data : null;
}

/** null si l'envoi est permis, sinon le délai d'attente en secondes. */
export async function consumeMailSendQuota(
  userId: string,
  storage: BetterAuthRateLimitStorage = getRateLimitStorage(),
): Promise<number | null> {
  const result = await storage.consume(`mail-send:${userId}`, MAIL_SEND_RULE);
  return result.allowed ? null : (result.retryAfter ?? MAIL_SEND_RULE.window);
}
