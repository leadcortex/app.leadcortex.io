// frontend/lib/companies/database.ts

import type { CompanyResult, DirectoryCountry } from "@shared/domain/directory";
import {
  recordCompanyDirectoryUse,
  searchCompanyDirectory,
} from "@server/directory/directory.functions";

export type { CompanyResult } from "@shared/domain/directory";
export { directoryIdentifier } from "@shared/domain/directory";
export type CompanyDetail = CompanyResult;

const CACHE_TTL_MS = 1000 * 60 * 30;

type CacheEntry<T> = { value: T; expiresAt: number };
const memCache = new Map<string, CacheEntry<CompanyResult[]>>();

/**
 * Recherche dans l'annuaire LeadCortex (France + USA). Le serveur interroge la
 * base partagée puis les registres publics (SIRENE, SEC EDGAR, GLEIF) et
 * enregistre les fiches trouvées : la base grandit avec chaque recherche.
 */
export async function searchCompanies(
  query: string,
  limit = 20,
  country: DirectoryCountry = "ALL",
): Promise<CompanyResult[]> {
  const q = query.trim().slice(0, 120);
  if (!q) return [];

  const cacheKey = `${country}::${q}::${limit}`;
  const cached = memCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  try {
    const value = await searchCompanyDirectory({
      data: { query: q, country, limit: Math.min(Math.max(limit, 1), 25) },
    });
    if (value.length > 0) memCache.set(cacheKey, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  } catch (error) {
    console.error("[company-database] Recherche impossible :", error);
    return [];
  }
}

export async function getCompanyBySiren(siren: string): Promise<CompanyResult | null> {
  const clean = siren.trim();
  if (!clean) return null;
  const results = await searchCompanies(clean, 1, "FR");
  return results[0] ?? null;
}

/**
 * Signale qu'une fiche de l'annuaire a été utilisée (ajoutée par un client).
 * `domain` : site web saisi par le client, qui complète la fiche partagée si
 * elle n'en a pas encore. N'échoue jamais côté interface.
 */
export function recordCompanyUse(company: Pick<CompanyResult, "id">, domain?: string): void {
  const clean = domain
    ?.toLowerCase()
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  const valid = clean && /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(clean) ? clean : undefined;
  void recordCompanyDirectoryUse({
    data: { id: company.id, ...(valid ? { domain: valid } : {}) },
  }).catch(() => undefined);
}

export function getCompanyLogoUrl(domain: string | null | undefined): string {
  if (!domain) return "";
  const clean = domain
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  if (!clean) return "";
  return `https://logo.clearbit.com/${clean}`;
}

const KNOWN_DOMAINS: Record<string, string> = {
  google: "google.com",
  apple: "apple.com",
  microsoft: "microsoft.com",
  amazon: "amazon.com",
  meta: "meta.com",
  facebook: "facebook.com",
  netflix: "netflix.com",
  spotify: "spotify.com",
  airbnb: "airbnb.com",
  uber: "uber.com",
  stripe: "stripe.com",
  shopify: "shopify.com",
  slack: "slack.com",
  notion: "notion.so",
  figma: "figma.com",
  adobe: "adobe.com",
  salesforce: "salesforce.com",
  zoom: "zoom.us",
  linkedin: "linkedin.com",
  tesla: "tesla.com",
  nvidia: "nvidia.com",
  openai: "openai.com",
  github: "github.com",
  dropbox: "dropbox.com",
  twitter: "twitter.com",
  x: "x.com",
};

export function knownDomainFromName(name: string): string | null {
  const clean = name.trim().toLowerCase();
  if (!clean) return null;

  for (const [key, domain] of Object.entries(KNOWN_DOMAINS)) {
    if (clean === key || clean.startsWith(key + " ") || clean.startsWith(key + "-")) {
      return domain;
    }
  }

  return null;
}

export function guessDomainFromName(name: string): string | null {
  const clean = name.trim().toLowerCase();
  if (!clean) return null;

  const knownDomain = knownDomainFromName(clean);
  if (knownDomain) return knownDomain;

  const normalized = clean
    .replace(/\b(sas|sarl|sa|sasu|eurl|sci|scp|gie|group|groupe|france|fr)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
  if (normalized.length >= 3 && normalized.length <= 30) {
    return `${normalized}.fr`;
  }

  return null;
}
