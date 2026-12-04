// src/server/mail/mail-people.server.ts
// Photos : celle du compte (profil Google) et celles des contacts (API People).
// Sans l'autorisation « contacts » ou sans l'API activée, la liste reste simplement vide.

import type { MailAddress, MailPhotos } from "@shared/types/mail-types";

export const CONTACT_SCOPES = [
  "https://www.googleapis.com/auth/contacts.readonly",
  "https://www.googleapis.com/auth/contacts.other.readonly",
];

const PEOPLE = "https://people.googleapis.com/v1";
const TTL = 60 * 60 * 1000;
const MAX_PAGES = 5;
// shortcut: cache en mémoire d'une seule instance ; passer par Redis si le site en a plusieurs.
const cache = new Map<string, { until: number; photos: MailPhotos }>();

type Person = {
  emailAddresses?: Array<{ value?: string }>;
  photos?: Array<{ url?: string; default?: boolean }>;
};

async function getJson<T>(url: string, token: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

export function photosByEmail(people: Person[]): Record<string, string> {
  const photos: Record<string, string> = {};
  for (const person of people) {
    // La photo « par défaut » de Google n'en est pas une : notre pastille la remplace.
    const url = person.photos?.find(
      (photo) => !photo.default && photo.url?.startsWith("https://"),
    )?.url;
    if (!url) continue;
    for (const { value } of person.emailAddresses ?? []) {
      if (value) photos[value.toLowerCase()] = url;
    }
  }
  return photos;
}

/** null : Google a refusé la liste. */
async function listPeople(path: string, key: string, token: string): Promise<Person[] | null> {
  const all: Person[] = [];
  let page = "";
  for (let i = 0; i < MAX_PAGES; i++) {
    const result = await getJson<Record<string, unknown>>(
      `${PEOPLE}/${path}&pageSize=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`,
      token,
    );
    if (!result) return i === 0 ? null : all;
    all.push(...((result[key] as Person[] | undefined) ?? []));
    page = typeof result.nextPageToken === "string" ? result.nextPageToken : "";
    if (!page) break;
  }
  return all;
}

export async function loadPhotos(accountId: string, token: string): Promise<MailPhotos> {
  const hit = cache.get(accountId);
  if (hit && hit.until > Date.now()) return hit.photos;
  const [profile, others, contacts] = await Promise.all([
    getJson<{ picture?: string }>("https://openidconnect.googleapis.com/v1/userinfo", token),
    listPeople(
      "otherContacts?readMask=emailAddresses,photos&sources=READ_SOURCE_TYPE_CONTACT&sources=READ_SOURCE_TYPE_PROFILE",
      "otherContacts",
      token,
    ),
    listPeople("people/me/connections?personFields=emailAddresses,photos", "connections", token),
  ]);
  const photos: MailPhotos = {
    me: profile?.picture?.startsWith("https://") ? profile.picture : null,
    contacts: photosByEmail([...(others ?? []), ...(contacts ?? [])]),
    contactsBlocked: others === null && contacts === null,
  };
  // Un refus n’est pas gardé : la photo arrive dès que Google est réglé.
  if (!photos.contactsBlocked) cache.set(accountId, { until: Date.now() + TTL, photos });
  return photos;
}

const ROBOT =
  /^(no-?reply|do-?not-?reply|ne-?pas-?repondre|info|contact|hello|bonjour|team|equipe|support|help|news|newsletter|notifications?|alerts?|billing|facturation|sales|marketing|admin|service|security|jobs|updates?|mailer|account)s?([-+._].*)?$|noreply|notification/i;
const PERSONAL_DOMAINS =
  /@(gmail|googlemail|outlook|hotmail|live|msn|yahoo|icloud|me|orange|wanadoo|free|sfr|laposte|proton|protonmail|gmx|aol)\.[a-z.]+$/i;

/** notifications.linkedin.com → linkedin.com (et mail.exemple.co.uk → exemple.co.uk). */
export function senderKind(address: MailAddress) {
  const person = isPerson(address);
  const labels = address.email.toLowerCase().split("@")[1]?.split(".") ?? [];
  const keep = (labels.at(-2)?.length ?? 9) <= 3 && labels.at(-1)?.length === 2 ? 3 : 2;
  const domain =
    person || PERSONAL_DOMAINS.test(address.email) || labels.length < 2
      ? null
      : labels.slice(-keep).join(".");
  return { ...address, person, domain };
}

/** Devine si l'expéditeur est une personne (silhouette) ou une entreprise (lettre). */
export function isPerson({ name, email }: MailAddress): boolean {
  const [local = ""] = email.toLowerCase().split("@");
  if (ROBOT.test(local)) return false;
  if (PERSONAL_DOMAINS.test(email)) return true;
  // Adresse professionnelle : « Léa Martin » <lea@…> est une personne, « Neon » <bryan@…> non.
  const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = plain(name).split(/\s+/).filter(Boolean);
  return words.length >= 2 && words.some((word) => word.length > 2 && plain(local).includes(word));
}
