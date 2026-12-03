// src/shared/domain/directory.ts

import { z } from "zod";

export const DIRECTORY_SOURCES = ["SIRENE", "GLEIF", "SEC"] as const;
export type DirectorySource = (typeof DIRECTORY_SOURCES)[number];

export const DIRECTORY_COUNTRIES = ["ALL", "FR", "US"] as const;
export type DirectoryCountry = (typeof DIRECTORY_COUNTRIES)[number];

/** Une fiche de l'annuaire, telle que l'affiche l'application. */
export type CompanyResult = {
  /** SIREN pour SIRENE, « GLEIF:<LEI> » ou « SEC:<CIK> » sinon. */
  id: string;
  name: string;
  domain: string | null;
  industry: string;
  industryCode: string;
  location: string;
  city: string;
  countryCode: string;
  employees: number;
  size: string;
  category: string;
  active: boolean;
  createdAt: string | null;
  source: DirectorySource;
  sourceUrl: string;
};

export const searchDirectorySchema = z.strictObject({
  query: z.string().trim().min(1).max(120),
  country: z.enum(DIRECTORY_COUNTRIES).default("ALL"),
  limit: z.number().int().min(1).max(25).default(20),
});
export type SearchDirectoryInput = z.output<typeof searchDirectorySchema>;

export const directoryUseSchema = z.strictObject({
  id: z.string().trim().min(1).max(80),
  domain: z
    .string()
    .trim()
    .max(253)
    .regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/i)
    .optional(),
});
export type DirectoryUseInput = z.output<typeof directoryUseSchema>;

/** Libellé de l'identifiant officiel (SIREN, LEI, CIK). */
export function directoryIdentifier(company: Pick<CompanyResult, "id" | "source">): string {
  if (company.source === "SIRENE") return `SIREN ${company.id}`;
  const [, value = company.id] = company.id.split(":");
  return company.source === "SEC" ? `CIK ${value}` : `LEI ${value}`;
}

/** Nom normalisé pour la recherche (minuscules, sans accents ni ponctuation). */
export function normalizeCompanyName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
