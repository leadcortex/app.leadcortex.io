// src/server/mail/mailer.server.ts

import { createTransport } from "nodemailer";

function required(name: "SMTP_HOST" | "SMTP_PORT" | "SMTP_FROM"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required to send e-mails.`);
  }
  return value;
}

export async function sendMail(message: {
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  if (/[\s,;<>]/.test(message.to)) {
    throw new Error("Invalid e-mail recipient.");
  }
  const port = Number(required("SMTP_PORT"));
  const transport = createTransport({
    host: required("SMTP_HOST"),
    port,
    secure: port === 465,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  await transport.sendMail({
    from: required("SMTP_FROM"),
    to: { name: "", address: message.to },
    subject: message.subject,
    text: message.text,
  });
}
