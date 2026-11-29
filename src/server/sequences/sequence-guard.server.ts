// src/server/sequences/sequence-guard.server.ts
//
// Garde-fous de la génération IA : taille des entrées et quotas par utilisateur.

import { z } from "zod";

import { createRateLimiter, type RateLimitRule } from "../security/rate-limit.server";

export const SEQUENCE_PROMPT_MAX = 2000;
export const SEQUENCE_AUDIENCE_MAX = 300;
export const SEQUENCE_TONES = ["direct", "consultatif", "chaleureux", "technique"] as const;

export const GenerateSequenceInput = z.object({
  prompt: z.string().trim().min(3).max(SEQUENCE_PROMPT_MAX),
  audience: z.string().trim().max(SEQUENCE_AUDIENCE_MAX).optional(),
  tone: z.enum(SEQUENCE_TONES).optional(),
  stepCount: z.number().int().min(2).max(8).optional(),
});

export type GenerateSequenceInput = z.infer<typeof GenerateSequenceInput>;

function positiveIntFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function sequenceRateLimitRules(): RateLimitRule[] {
  return [
    { limit: positiveIntFromEnv("AI_SEQUENCE_LIMIT_PER_MINUTE", 5), windowMs: 60_000 },
    { limit: positiveIntFromEnv("AI_SEQUENCE_LIMIT_PER_HOUR", 30), windowMs: 3_600_000 },
    { limit: positiveIntFromEnv("AI_SEQUENCE_LIMIT_PER_DAY", 100), windowMs: 86_400_000 },
  ];
}

export const sequenceRateLimiter = createRateLimiter(sequenceRateLimitRules());
