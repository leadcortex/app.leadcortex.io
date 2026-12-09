// frontend/lib/legal/company.ts
//
// SEUL endroit à remplir pour les pages légales (mentions, CGU, CGV, confidentialité,
// cookies, DPA, paiement) et les factures PDF. Une valeur à null s'affiche sur le site
// comme un repère discret « en cours d'immatriculation » ; ne rien inventer ici.

export type Processor = {
  name: string;
  /** Ce que le sous-traitant fait pour Sonavit. */
  purpose: string;
  /** Données qui lui sont confiées. */
  data: string;
  /** Pays ou région : vérifié, ou « à confirmer ». */
  location: string;
  /** Base du transfert hors UE, si applicable. */
  transfer: string;
  /** « always » : toujours ; « optional » : seulement si l'utilisateur active la fonction. */
  usage: "always" | "optional";
};
// L'origine de chaque sous-traitant est en commentaire : ce fichier part dans le navigateur.

export const COMPANY = {
  brand: "Sonavit",
  domain: "sonavit.com",
  /** Date affichée sur toutes les pages légales : à mettre à jour à chaque révision. */
  lastUpdated: "9 décembre 2026",

  name: "Sonavit Technologies",
  // À remplir quand l'immatriculation est faite (laisser null d'ici là).
  legalForm: null as string | null, // ex. « SAS »
  capital: null as string | null, // ex. « 1 000 € »
  siren: null as string | null,
  registry: null as string | null, // RCS ou RNE, avec la ville si RCS
  address: null as string | null, // adresse du siège
  vatNumber: null as string | null, // n° de TVA intracommunautaire
  publicationDirector: null as string | null,
  phone: null as string | null,
  contactEmail: null as string | null, // laisser null : les adresses ci-dessous servent de contact
  /**
   * Mention de franchise en base de TVA, par ex. « TVA non applicable, art. 293 B du CGI ».
   * À CONFIRMER avec votre comptable avant de la renseigner ; null = TVA normale (20 %).
   */
  tvaMention: null as string | null,

  emails: {
    general: "contact@sonavit.com",
    legal: "legal@sonavit.com",
    privacy: "privacy@sonavit.com",
    security: "security@sonavit.com",
  },

  host: {
    name: "Render Services, Inc.",
    website: "render.com",
    // Render ne publie pas d'adresse postale sur ses pages privacy/terms : ne pas en inventer.
    address: null as string | null,
  },

  /** Médiateur de la consommation : inutile tant que le service est réservé aux professionnels. */
  mediator: null as string | null,

  /**
   * Sous-traitants et destinataires réellement présents dans le code. Ajouter ou retirer
   * une ligne ici met à jour confidentialité, DPA et cookies d'un coup.
   */
  processors: [
    {
      name: "Render Services, Inc. (render.com)",
      purpose: "Hébergement de l'application et du site",
      data: "Toutes les données qui transitent par le serveur de l'application ; journaux techniques (adresse IP)",
      location:
        "Région du service prévue : Francfort (Allemagne), à confirmer. Render indique que ses services sont exploités aux États-Unis.",
      transfer:
        "Render déclare adhérer au Data Privacy Framework UE-États-Unis ; clauses contractuelles types à confirmer dans son accord de traitement",
      usage: "always",
      // Source dans le code : docs/DEPLOIEMENT-GRATUIT.md (hébergement), src/server/
    },
    {
      name: "Neon (base de données PostgreSQL)",
      purpose: "Stockage de la base de données (comptes, prospects, tâches, abonnements)",
      data: "Données de compte, de prospection, d'usage et d'abonnement ; clés API et jetons chiffrés",
      location: "Région prévue : Francfort (Allemagne), à confirmer",
      transfer: "À confirmer (accord de traitement du fournisseur)",
      usage: "always",
      // Source dans le code : scripts/setup-neon.mjs, DATABASE_URL (.env.example)
    },
    {
      name: "Upstash (Redis)",
      purpose: "Limitation du nombre de requêtes (sécurité) et tâches de fond",
      data: "Compteurs techniques liés à une adresse IP ou à un compte, de courte durée",
      location: "Région prévue : Francfort (Allemagne), à confirmer",
      transfer: "À confirmer (accord de traitement du fournisseur)",
      usage: "always",
      // Source dans le code : src/server/security/rate-limit.server.ts, REDIS_URL
    },
    {
      name: "Stripe Payments Europe, Ltd. (Irlande)",
      purpose: "Encaissement des abonnements, portail de facturation et de résiliation",
      data: "Identité, adresse e-mail, moyen de paiement (saisi chez Stripe uniquement), historique des paiements",
      location: "Irlande ; des traitements aux États-Unis sont possibles",
      transfer:
        "Stripe, Inc. déclare adhérer au Data Privacy Framework UE-États-Unis et utiliser des clauses contractuelles types",
      usage: "always",
      // Source dans le code : src/server/billing/stripe.server.ts
    },
    {
      name: "Google (connexion Google, Gmail)",
      purpose:
        "Connexion avec Google (OAuth) et, si vous la connectez, lecture et envoi d'e-mails depuis votre boîte Gmail",
      data: "Adresse e-mail, nom, photo de profil ; messages et contacts de votre boîte Gmail si vous la connectez (jetons conservés chiffrés)",
      location: "À confirmer (Google LLC et Google Ireland Limited)",
      transfer: "À confirmer (Data Privacy Framework ou clauses contractuelles types)",
      usage: "optional",
      // Source dans le code : src/server/auth/google-config.server.ts, src/server/mail/gmail*.server.ts
    },
    {
      name: "Fournisseur d'envoi d'e-mails (SMTP, Brevo prévu)",
      purpose: "Envoi des e-mails du service (confirmation d'adresse, mot de passe oublié)",
      data: "Adresse e-mail du destinataire et contenu du message",
      location: "À confirmer",
      transfer: "À confirmer",
      usage: "always",
      // Source dans le code : src/server/mail/mailer.server.ts, SMTP_* (.env.example)
    },
    {
      name: "Fournisseurs d'IA : Google Gemini, OpenAI, Anthropic, Mistral AI, Groq, DeepSeek, Perplexity",
      purpose:
        "Assistant IA : vos questions et les données que vous lui soumettez sont transmises au fournisseur dont vous avez enregistré la clé (BYOK), ou à celui de la clé de secours de Sonavit si elle est activée",
      data: "Texte des échanges avec l'assistant et données de prospects que vous y joignez",
      location: "Selon le fournisseur choisi (hors UE possible) : à confirmer pour chacun",
      transfer:
        "Selon le fournisseur ; vous restez seul contractant pour votre propre clé (voir CGU, article 5)",
      usage: "optional",
      // Source dans le code : src/server/assistant/assistant.server.ts, frontend/lib/ai/api-key-providers.ts
    },
    {
      name: "Sources publiques de données d'entreprises et d'adresses : API Recherche d'entreprises (État français), BODACC, GLEIF, Géoplateforme IGN, Photon (Komoot)",
      purpose: "Recherche et enrichissement d'entreprises, géocodage d'adresses pour la carte",
      data: "Termes de recherche, adresses et identifiants d'entreprises (SIREN) saisis ; pas de compte transmis",
      location: "À confirmer pour chacun (services publics français pour la plupart)",
      transfer: "Sans objet pour les services français ; à confirmer pour les autres",
      usage: "optional",
      // Source dans le code : src/server/map/map-sources.server.ts, module des signaux « why now »
    },
    {
      name: "OpenFreeMap (fonds de carte)",
      purpose: "Affichage des fonds de carte dans votre navigateur",
      data: "Adresse IP et zone de carte affichée, transmises directement par votre navigateur",
      location: "À confirmer",
      transfer: "À confirmer",
      usage: "optional",
      // Source dans le code : frontend/components/map/map-canvas.tsx
    },
    {
      name: "Google Fonts (polices de caractères)",
      purpose: "Chargement des polices d'affichage du site",
      data: "Adresse IP et en-têtes de votre navigateur, transmis directement à Google (hébergement des polices prévu en interne prochainement)",
      location: "À confirmer (Google)",
      transfer: "À confirmer",
      usage: "always",
      // Source dans le code : frontend/routes/__root.tsx
    },
  ] satisfies Processor[],
};
