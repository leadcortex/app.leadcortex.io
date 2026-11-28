// src/server/auth/auth-emails.ts

type AuthEmail = { subject: string; text: string };

function authEmail(subject: string, intro: string, url: string, validity?: string): AuthEmail {
  return {
    subject,
    text: [
      "Bonjour,",
      "",
      intro,
      "",
      url,
      "",
      ...(validity ? [validity, ""] : []),
      "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
      "",
      "LeadCortex",
    ].join("\n"),
  };
}

export const verificationEmail = (url: string): AuthEmail =>
  authEmail(
    "Confirmez votre adresse e-mail LeadCortex",
    "Pour confirmer votre adresse e-mail, ouvrez ce lien :",
    url,
    "Ce lien est valable 1 heure.",
  );

export const resetPasswordEmail = (url: string): AuthEmail =>
  authEmail(
    "Réinitialisez votre mot de passe LeadCortex",
    "Pour choisir un nouveau mot de passe, ouvrez ce lien :",
    url,
    "Ce lien est valable 30 minutes.",
  );

export const existingAccountEmail = (loginUrl: string): AuthEmail =>
  authEmail(
    "Vous avez déjà un compte LeadCortex",
    "Une inscription a été demandée avec cette adresse, qui a déjà un compte. Pour vous connecter, ouvrez ce lien :",
    loginUrl,
  );
