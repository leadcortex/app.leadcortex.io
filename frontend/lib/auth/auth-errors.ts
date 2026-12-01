// frontend/lib/auth/auth-errors.ts

const GENERAL = "Une erreur est survenue. Réessayez.";
const TOO_MANY = "Trop de tentatives. Patientez un moment avant de réessayer.";
const WRONG_CREDENTIALS =
  "E-mail ou mot de passe incorrect. Si vous venez de vous inscrire, confirmez votre adresse avec l'e-mail reçu.";
const DEAD_LINK = "Ce lien n'est plus valide.";

const MESSAGES = new Map<string, string>([
  ["INVALID_EMAIL_OR_PASSWORD", WRONG_CREDENTIALS],
  ["USER_NOT_FOUND", WRONG_CREDENTIALS],
  [
    "EMAIL_NOT_VERIFIED",
    "Adresse non confirmée. Un nouvel e-mail de confirmation vient d'être envoyé.",
  ],
  ["INVALID_EMAIL", "Adresse e-mail non valide."],
  ["VALIDATION_ERROR", "Vérifiez les informations saisies."],
  ["PASSWORD_COMPROMISED", "Ce mot de passe figure dans une fuite connue."],
  ["PASSWORD_TOO_SHORT", "12 caractères minimum."],
  ["PASSWORD_TOO_LONG", "Mot de passe trop long."],
  ["INVALID_TOKEN", DEAD_LINK],
  ["TOKEN_EXPIRED", DEAD_LINK],
  ["PROVIDER_NOT_FOUND", "La connexion Google n'est pas encore configurée. Utilisez votre e-mail."],
  ["account_not_linked", "Cette adresse a déjà un compte. Connectez-vous avec votre mot de passe."],
]);

export function authErrorMessage(error: { code?: string; status?: number }): string {
  if (error.status === 429) return TOO_MANY;
  return MESSAGES.get(error.code ?? "") ?? GENERAL;
}
