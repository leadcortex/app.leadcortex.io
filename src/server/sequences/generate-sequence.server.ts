// src/server/sequences/generate-sequence.server.ts

import { z } from "zod";

import { getCurrentUser } from "../auth/session.server";
import { isSameOriginRequest } from "../http/web.server";
import { generateSequenceWithAi } from "./sequence-ai.server";

export const GenerateSequenceInput = z.object({
  prompt: z.string().min(3).max(2000),
  audience: z.string().max(200).optional(),
  tone: z.string().max(50).optional(),
  stepCount: z.number().min(2).max(8).optional(),
});

export type GenerateSequenceInput = z.infer<typeof GenerateSequenceInput>;

export async function generateSequenceForRequest(request: Request, data: GenerateSequenceInput) {
  if (!isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");

  const user = await getCurrentUser(request);
  if (!user) throw new Error("Authentification requise.");

  return generateSequenceWithAi(data);
}
