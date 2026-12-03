// src/server/db/auth-schema.ts

import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

const createdAt = (name = "created_at") =>
  timestamp(name, { withTimezone: true, mode: "date" }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    firstName: text("first_name"),
    lastName: text("last_name"),
    fullName: text("full_name"),
    avatarUrl: text("avatar_url"),
    locale: varchar("locale", { length: 12 }).notNull().default("fr"),
    plan: varchar("plan", { length: 32 }).notNull().default("free"),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
  },
  (table) => [
    uniqueIndex("auth_sessions_token_unique").on(table.token),
    index("auth_sessions_user_id_idx").on(table.userId),
    index("auth_sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    uniqueIndex("auth_accounts_provider_account_unique").on(table.providerId, table.accountId),
    index("auth_accounts_user_id_idx").on(table.userId),
  ],
);

export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [index("auth_verifications_identifier_idx").on(table.identifier)],
);

export const mailAccounts = pgTable(
  "mail_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerUserId: text("provider_user_id").notNull(),
    address: text("address").notNull(),
    accessTokenEncrypted: text("access_token_encrypted"),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true, mode: "date" }),
    scopes: text("scopes").array().notNull().default([]),
    imapHost: text("imap_host"),
    imapPort: integer("imap_port"),
    status: varchar("status", { length: 24 }).notNull().default("connected"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("mail_accounts_user_provider_identity_unique").on(
      table.userId,
      table.provider,
      table.providerUserId,
    ),
    index("mail_accounts_user_id_idx").on(table.userId),
    index("mail_accounts_status_idx").on(table.status),
  ],
);

export const prospects = pgTable(
  "prospects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text("email"),
    companyName: text("company_name"),
    status: text("status").notNull().default("queued"),
    name: text("name").notNull().default(""),
    title: text("title").notNull().default(""),
    industry: text("industry").notNull().default(""),
    location: text("location").notNull().default(""),
    score: real("score"),
    stage: text("stage"),
    saved: boolean("saved").notNull().default(false),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    notes: text("notes"),
    signal: text("signal"),
    phone: text("phone"),
    avatarUrl: text("avatar_url"),
    companyLogoUrl: text("company_logo_url"),
    linkedinUrl: text("linkedin_url"),
    websiteUrl: text("website_url"),
    enrichmentData: jsonb("enrichment_data").$type<{
      linkedinUrl?: string;
      phone?: string;
      technologies?: string[];
      companySize?: string;
      customAttributes?: Record<string, unknown>;
    }>(),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    index("prospects_user_id_idx").on(table.userId),
    index("prospects_email_idx").on(table.email),
    index("prospects_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    domain: text("domain").notNull().default(""),
    industry: text("industry").notNull().default(""),
    location: text("location").notNull().default(""),
    size: text("size").notNull().default(""),
    revenue: text("revenue").notNull().default(""),
    employees: integer("employees").notNull().default(0),
    intent: text("intent").notNull().default("warm"),
    saved: boolean("saved").notNull().default(false),
    companyLogoUrl: text("company_logo_url"),
    linkedinUrl: text("linkedin_url"),
    websiteUrl: text("website_url"),
    description: text("description"),
    notes: text("notes"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [index("companies_user_created_idx").on(table.userId, table.createdAt)],
);

export const userProfiles = pgTable("user_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  role: varchar("role", { length: 120 }),
  icp: varchar("icp", { length: 2000 }),
  channel: varchar("channel", { length: 120 }),
  sector: varchar("sector", { length: 120 }),
  goal: varchar("goal", { length: 120 }),
  tone: varchar("tone", { length: 120 }),
  valueProposition: varchar("value_proposition", { length: 2000 }),
  objections: varchar("objections", { length: 2000 }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  skippedAt: timestamp("skipped_at", { withTimezone: true, mode: "date" }),
  updatedAt: createdAt("updated_at"),
});

export const userApiKeys = pgTable(
  "user_api_keys",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    last4: varchar("last4", { length: 4 }).notNull(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [primaryKey({ columns: [table.userId, table.provider] })],
);

/**
 * Annuaire partagé d'entreprises (France + USA), rempli à la demande : chaque
 * recherche d'un client interroge les registres publics gratuits et enregistre
 * les fiches trouvées. Uniquement des informations au niveau de l'entreprise
 * (jamais de contact importé par un client). `hidden` = opposition / retrait.
 */
export const companyDirectory = pgTable(
  "company_directory",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: varchar("source", { length: 16 }).notNull(),
    sourceId: varchar("source_id", { length: 64 }).notNull(),
    country: varchar("country", { length: 2 }).notNull(),
    name: text("name").notNull(),
    searchName: text("search_name").notNull(),
    domain: text("domain"),
    domainOrigin: varchar("domain_origin", { length: 16 }),
    industry: text("industry").notNull().default(""),
    industryCode: varchar("industry_code", { length: 16 }).notNull().default(""),
    city: text("city").notNull().default(""),
    postalCode: varchar("postal_code", { length: 16 }).notNull().default(""),
    region: varchar("region", { length: 64 }).notNull().default(""),
    employees: integer("employees").notNull().default(0),
    size: varchar("size", { length: 32 }).notNull().default(""),
    category: varchar("category", { length: 64 }).notNull().default(""),
    active: boolean("active").notNull().default(true),
    foundedOn: varchar("founded_on", { length: 10 }),
    sourceUrl: text("source_url").notNull(),
    hidden: boolean("hidden").notNull().default(false),
    useCount: integer("use_count").notNull().default(0),
    fetchedAt: createdAt("fetched_at"),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    uniqueIndex("company_directory_source_uq").on(table.source, table.sourceId),
    index("company_directory_country_name_idx").on(table.country, table.searchName),
  ],
);
