// src/server/mail/mailer.server.ts

import { createTransport } from "nodemailer";

const LABEL = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?";
const RECIPIENT = new RegExp(
  `^[A-Za-z0-9!#$%&'*+/=?^_\`{|}~-]+(?:\\.[A-Za-z0-9!#$%&'*+/=?^_\`{|}~-]+)*@${LABEL}(?:\\.${LABEL})+$`,
);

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
  if (message.to.length > 254 || !RECIPIENT.test(message.to)) {
    throw new Error("Invalid e-mail recipient.");
  }
  if (!process.env.SMTP_HOST) {
    // En production l'inscription par e-mail exige la vérification : l'absence de SMTP est une panne.
    if (process.env.NODE_ENV === "production") throw new Error("SMTP_HOST is required in production.");
    // Pas de serveur d'envoi configuré : l'e-mail n'est pas envoyé (la connexion
    // Google reste possible). Le destinataire n'est pas journalisé.
    console.warn(`[mail] SMTP_HOST absent : e-mail « ${message.subject} » non envoyé.`);
    return;
  }
  const port = Number(required("SMTP_PORT"));
  const host = required("SMTP_HOST");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!!user !== !!pass) {
    throw new Error("SMTP_USER and SMTP_PASS must be set together.");
  }
  const isLocal = ["localhost", "127.0.0.1", "mailpit"].includes(host);
  const transport = createTransport({
    host,
    port,
    secure: port === 465,
    // Hors du poste local : chiffrement obligatoire (STARTTLS sur 587).
    requireTLS: !isLocal && port !== 465,
    ...(user && pass ? { auth: { user, pass } } : {}),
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
