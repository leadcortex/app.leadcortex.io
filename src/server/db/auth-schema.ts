// src/server/db/auth-schema.ts

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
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

export const authIdentities = pgTable(
  "auth_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerUserId: text("provider_user_id").notNull(),
    email: text("email").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("auth_identities_provider_user_unique").on(table.provider, table.providerUserId),
    index("auth_identities_user_id_idx").on(table.userId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    createdAt: createdAt(),
    userAgent: text("user_agent"),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_unique").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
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
    email: text("email").notNull(),
    companyName: text("company_name"),
    status: text("status").notNull().default("raw"),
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
  ],
);

export const CRM_RECORD_KINDS = ["lead", "company", "deal", "task", "sequence"] as const;
export type CrmRecordKind = (typeof CRM_RECORD_KINDS)[number];

export const crmRecords = pgTable(
  "crm_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 16 }).$type<CrmRecordKind>().notNull(),
    clientId: varchar("client_id", { length: 64 }).notNull(),
    position: doublePrecision("position").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    uniqueIndex("crm_records_user_kind_client_unique").on(
      table.userId,
      table.kind,
      table.clientId,
    ),
    index("crm_records_user_kind_position_idx").on(table.userId, table.kind, table.position),
    check(
      "crm_records_kind_check",
      sql`${table.kind} in ('lead', 'company', 'deal', 'task', 'sequence')`,
    ),
  ],
);

// Préférences et paramètres de l'utilisateur (thème, disposition, notifications,
// réglages de l'assistant…). Une ligne par clé autorisée ; la liste blanche des
// clés et la taille maximale de chaque valeur sont contrôlées côté serveur.
export const userSettings = pgTable(
  "user_settings",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: varchar("key", { length: 96 }).notNull(),
    // Texte brut tel que stocké par l'interface (souvent du JSON). Colonne text
    // et non jsonb : le pilote re-parserait les chaînes qui ressemblent à du JSON.
    value: text("value").notNull(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [uniqueIndex("user_settings_user_key_unique").on(table.userId, table.key)],
);

export const AI_PROVIDERS = [
  "anthropic",
  "openai",
  "google",
  "perplexity",
  "deepseek",
  "mistral",
  "groq",
] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

// Clés API des fournisseurs IA de l'utilisateur. La clé n'est jamais stockée en
// clair : `key_encrypted` contient un chiffrement AES-256-GCM lié à
// l'utilisateur et au fournisseur. Seuls les 4 derniers caractères sont gardés
// lisibles pour l'affichage. Une clé révoquée perd son chiffré (NULL) et ne
// garde que ses métadonnées pour l'historique.
export const userApiKeys = pgTable(
  "user_api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 24 }).$type<AiProvider>().notNull(),
    label: varchar("label", { length: 40 }),
    keyEncrypted: text("key_encrypted"),
    last4: varchar("last4", { length: 4 }).notNull(),
    status: varchar("status", { length: 12 })
      .$type<"active" | "paused" | "revoked">()
      .notNull()
      .default("active"),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true, mode: "date" }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: "date" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    index("user_api_keys_user_id_idx").on(table.userId),
    check(
      "user_api_keys_status_check",
      sql`${table.status} in ('active', 'paused', 'revoked')`,
    ),
    check(
      "user_api_keys_provider_check",
      sql`${table.provider} in ('anthropic', 'openai', 'google', 'perplexity', 'deepseek', 'mistral', 'groq')`,
    ),
    check(
      "user_api_keys_secret_check",
      sql`(${table.status} = 'revoked') = (${table.keyEncrypted} is null)`,
    ),
  ],
);
