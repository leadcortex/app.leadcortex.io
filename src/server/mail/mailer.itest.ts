// src/server/mail/mailer.itest.ts

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, expect, test } from "vitest";

import { sendMail } from "./mailer.server";

const mailpit = "http://127.0.0.1:8025/api/v1";
const to = "essai@test.localhost";
const subject = `Essai ${randomUUID()}`;
const sent: string[] = [];

async function findSent() {
  const response = await fetch(`${mailpit}/search?query=${encodeURIComponent(`to:${to}`)}`);
  const { messages } = (await response.json()) as {
    messages: { ID: string; Subject: string; From: { Name: string; Address: string } }[];
  };
  return messages.find((message) => message.Subject === subject);
}

afterAll(async () => {
  if (sent.length === 0) return;
  await fetch(`${mailpit}/messages`, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ IDs: sent }),
  });
});

test("le message arrive avec l'expéditeur, le sujet et le texte", async () => {
  await sendMail({ to, subject, text: "Bonjour,\nceci est un essai." });

  const found = await findSent();
  expect(found?.From).toEqual({ Name: "LeadCortex", Address: "no-reply@leadcortex.localhost" });
  sent.push(found!.ID);

  const detail = (await (await fetch(`${mailpit}/message/${found!.ID}`)).json()) as {
    Text: string;
  };
  expect(detail.Text.replaceAll("\r\n", "\n").trim()).toBe("Bonjour,\nceci est un essai.");
});
