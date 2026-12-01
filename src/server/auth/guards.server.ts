// src/server/auth/guards.server.ts

import { redirect } from "@tanstack/react-router";

import { getOnboardingForRequest } from "../onboarding/onboarding.server";
import { getCurrentUser } from "./session.server";

export async function requireOnboardedUserForRequest(request: Request): Promise<{ id: string }> {
  const user = await getCurrentUser(request);
  if (!user) throw redirect({ to: "/login" });
  const { done } = await getOnboardingForRequest(request);
  if (!done) throw redirect({ to: "/onboarding" });
  return { id: user.id };
}
