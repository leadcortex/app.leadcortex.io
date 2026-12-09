// frontend/lib/onboarding/nav-tour-steps.ts
// Textes de la visite guidée de la navigation : un seul endroit à modifier.
// `to` repère le lien dans la barre latérale (ordinateur), `mobileKey` le bouton de la barre mobile
// (attribut data-mobile-nav-key). Une étape dont la cible n'est pas à l'écran est sautée.

export type NavTourStep = {
  to?: string;
  mobileKey?: string;
  title: string;
  text: string;
};

export const NAV_TOUR_STEPS: NavTourStep[] = [
  {
    to: "/app",
    mobileKey: "home",
    title: "Dashboard",
    text: "Votre point de départ : l'état de votre activité et ce qui demande votre attention aujourd'hui.",
  },
  {
    to: "/app/people",
    mobileKey: "people",
    title: "Prospects",
    text: "Vos fiches de prospects, rangées en listes. Ajoutez-les à la main ou importez un fichier CSV.",
  },
  {
    to: "/app/companies",
    mobileKey: "companies",
    title: "Entreprises",
    text: "Les entreprises que vous voulez prospecter, avec leurs informations au même endroit.",
  },
  {
    to: "/app/carte",
    mobileKey: "carte",
    title: "Carte Lead",
    text: "Repérez des entreprises par ville et par secteur sur une carte, puis ajoutez-les à vos entreprises.",
  },
  {
    to: "/app/agent",
    mobileKey: "agent",
    title: "Agent IA",
    text: "Dites ce que vous cherchez en une phrase, par exemple « Trouve des agences web à Lyon ». L'agent fait le travail.",
  },
  {
    to: "/app/enrichment",
    mobileKey: "enrichment",
    title: "Enrichissement",
    text: "Complète vos fiches avec le registre public : identité de l'entreprise et ville.",
  },
  {
    to: "/app/sequences",
    mobileKey: "sequences",
    title: "Séquences",
    text: "Écrivez une suite d'étapes (email, LinkedIn, appel) ou faites-la générer, puis inscrivez-y des prospects. L'envoi automatique n'est pas encore actif.",
  },
  {
    to: "/app/emails",
    mobileKey: "emails",
    title: "Emails",
    text: "Votre boîte Gmail, pour lire, trier et répondre sans quitter Sonavit.",
  },
  {
    mobileKey: "other",
    title: "Autres pages",
    text: "Les pages qui ne sont pas dans la barre se trouvent ici.",
  },
];

export const NAV_TOUR_STORAGE_KEY = "sonavit:nav-tour-done";
