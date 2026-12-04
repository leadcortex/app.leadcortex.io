// frontend/components/mailbox/mail-api.ts
// Appels à l'API mail. Toute la logique Gmail est côté serveur.

import type { MailAction, MailSendInput } from "@shared/types/mail-types";

export async function mailFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/mail/${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });
  const payload = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !payload) {
    throw new Error(payload?.error ?? `La demande a échoué (${response.status}).`);
  }
  return payload;
}

const post = <T>(path: string, body: unknown) =>
  mailFetch<T>(path, { method: "POST", body: JSON.stringify(body) });

export const postAction = (
  accountId: string,
  action: MailAction,
  threadIds: string[],
  labelId?: string,
) => post("actions", { accountId, action, threadIds, labelId });

export const askAi = (accountId: string, threadId: string, task: "summary" | "reply") =>
  post<{ text: string }>("ai", { accountId, threadId, task });

export const sendMessage = (input: MailSendInput) => post("send", input);

export const saveDraft = (input: MailSendInput) => post<{ draftId: string }>("drafts", input);

export const deleteDraft = (accountId: string, draftId: string) =>
  mailFetch(`drafts?accountId=${accountId}&draftId=${encodeURIComponent(draftId)}`, {
    method: "DELETE",
  });
