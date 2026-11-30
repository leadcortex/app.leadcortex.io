// frontend/lib/ai/sequence.functions.ts

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { getCurrentUser, isSameOriginRequest } from "../../../src/server/auth/auth.server";
import { formatRetryAfter } from "../../../src/server/security/rate-limit.server";
import { generateSequenceWithAi } from "../../../src/server/sequences/sequence-ai.server";
import {
  GenerateSequenceInput,
  sequenceRateLimiter,
} from "../../../src/server/sequences/sequence-guard.server";

export const generateSequence = createServerFn({ method: "POST" })
  .validator((data: unknown) => GenerateSequenceInput.parse(data))
  .handler(async ({ data }) => {
    const request = getRequest();
    if (!isSameOriginRequest(request)) throw new Error("Origine de requête invalide.");

    const user = await getCurrentUser(request);
    if (!user) throw new Error("Authentification requise.");

    const quota = sequenceRateLimiter.consume(`sequence:${user.id}`);
    if (!quota.allowed) {
      throw new Error(
        `Limite de générations IA atteinte. Réessayez dans ${formatRetryAfter(quota.retryAfterMs)}.`,
      );
    }

    return generateSequenceWithAi(data);
  });
