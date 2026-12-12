// src/server/db/auth-schema.ts

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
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
    // Rempli par le plugin twoFactor de Better Auth.
    twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
    // Compte créé pendant la bêta gratuite (membre fondateur) ; posé à la création seulement.
    founderSince: timestamp("founder_since", { withTimezone: true, mode: "date" }),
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

// Double authentification (TOTP + codes de secours), chiffrés par Better Auth.
export const authTwoFactors = pgTable(
  "auth_two_factors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true, mode: "date" }),
  },
  (table) => [index("auth_two_factors_user_id_idx").on(table.userId)],
);

// Journal des actions admin, ajout seulement : lc_app peut lire et ajouter, jamais modifier ni effacer.
// Pas de clé étrangère : le journal survit à la suppression du compte admin.
export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").notNull(),
    sessionId: uuid("session_id"),
    action: varchar("action", { length: 64 }).notNull(),
    ipAddress: varchar("ip_address", { length: 64 }),
    // Cible et paramètres de l'action (ex. e-mail du compte et durée offerte).
    detail: varchar("detail", { length: 300 }),
    createdAt: createdAt(),
  },
  (table) => [index("admin_audit_log_actor_created_idx").on(table.actorId, table.createdAt)],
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
      sector?: string;
      customAttributes?: Record<string, unknown>;
    }>(),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true, mode: "date" }),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true, mode: "date" }),
    // Corbeille : une ligne avec deleted_at n'apparaît plus que dans la corbeille.
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
    // Ordre global du tableur ; null = jamais rangé, affiché après les autres.
    position: integer("position"),
    // Page de « Tous les prospects » (pagination du tableau) ; toutes à 0 = pages automatiques.
    page: integer("page").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    index("prospects_user_id_idx").on(table.userId),
    index("prospects_email_idx").on(table.email),
    index("prospects_user_created_idx").on(table.userId, table.createdAt),
    // Cible de la clé étrangère composée des activités : une activité ne peut
    // viser qu'un prospect du même utilisateur.
    uniqueIndex("prospects_id_user_uidx").on(table.id, table.userId),
    check("prospects_page_check", sql`${table.page} between 0 and 499`),
  ],
);

export const prospectActivities = pgTable(
  "prospect_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    prospectId: uuid("prospect_id").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull().default(""),
    body: text("body"),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }),
    doneAt: timestamp("done_at", { withTimezone: true, mode: "date" }),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      columns: [table.prospectId, table.userId],
      foreignColumns: [prospects.id, prospects.userId],
      name: "prospect_activities_prospect_owner_fk",
    }).onDelete("cascade"),
    index("prospect_activities_user_prospect_idx").on(
      table.userId,
      table.prospectId,
      table.createdAt,
    ),
    check(
      "prospect_activities_kind_check",
      sql`${table.kind} in ('note', 'call', 'email', 'meeting', 'task')`,
    ),
  ],
);

export const leadLists = pgTable(
  "lead_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Noms des pages d'affichage ("" = sans nom) ; nombre de pages = max(1, longueur).
    pageNames: text("page_names")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // Corbeille : une liste avec deleted_at n'est plus renvoyée.
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
    createdAt: createdAt(),
  },
  (table) => [
    index("lead_lists_user_idx").on(table.userId, table.createdAt),
    check("lead_lists_page_names_check", sql`cardinality(${table.pageNames}) <= 50`),
    // Cible de la clé étrangère composée des éléments de liste.
    uniqueIndex("lead_lists_id_user_uidx").on(table.id, table.userId),
  ],
);

export const leadListItems = pgTable(
  "lead_list_items",
  {
    // user_id répété pour que les clés étrangères composées interdisent de
    // mélanger la liste d'un utilisateur et le prospect d'un autre.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    listId: uuid("list_id").notNull(),
    leadId: uuid("lead_id").notNull(),
    position: integer("position").notNull(),
    // Index de page d'affichage (0 = première) ; tri : page puis position.
    page: integer("page").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.listId, table.leadId] }),
    check("lead_list_items_page_check", sql`${table.page} between 0 and 49`),
    foreignKey({
      columns: [table.listId, table.userId],
      foreignColumns: [leadLists.id, leadLists.userId],
      name: "lead_list_items_list_owner_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.leadId, table.userId],
      foreignColumns: [prospects.id, prospects.userId],
      name: "lead_list_items_lead_owner_fk",
    }).onDelete("cascade"),
    index("lead_list_items_lead_idx").on(table.leadId),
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
  (table) => [
    index("companies_user_created_idx").on(table.userId, table.createdAt),
    // Cible de la clé étrangère composée des affaires (deals).
    uniqueIndex("companies_id_user_uidx").on(table.id, table.userId),
  ],
);

// Tâches. prospect_id : clé étrangère composée (prospect_id, user_id) vers
// prospects, ON DELETE SET NULL (prospect_id), posée dans la migration SQL
// des droits (Drizzle ne sait pas limiter SET NULL à une colonne).
export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    prospectId: uuid("prospect_id"),
    title: text("title").notNull(),
    type: text("type").notNull(),
    priority: text("priority").notNull().default("med"),
    status: text("status").notNull().default("todo"),
    done: boolean("done").notNull().default(false),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }),
    description: text("description"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    subtasks: jsonb("subtasks")
      .$type<{ id: string; title: string; done: boolean }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    index("tasks_user_done_due_idx").on(table.userId, table.done, table.dueAt),
    check("tasks_title_check", sql`char_length(${table.title}) between 1 and 200`),
    check("tasks_type_check", sql`${table.type} in ('call', 'email', 'linkedin', 'follow-up')`),
    check("tasks_priority_check", sql`${table.priority} in ('high', 'med', 'low')`),
    check("tasks_status_check", sql`${table.status} in ('todo', 'in-progress', 'blocked', 'done')`),
    check("tasks_description_check", sql`char_length(${table.description}) <= 2000`),
    check("tasks_tags_check", sql`cardinality(${table.tags}) <= 20`),
    check(
      "tasks_subtasks_check",
      sql`jsonb_typeof(${table.subtasks}) = 'array' and jsonb_array_length(${table.subtasks}) <= 50 and pg_column_size(${table.subtasks}) <= 32768`,
    ),
  ],
);

// Affaires. prospect_id et company_id : clés étrangères composées avec
// ON DELETE SET NULL (colonne), posées dans la migration SQL des droits.
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    prospectId: uuid("prospect_id"),
    companyId: uuid("company_id"),
    name: text("name").notNull(),
    amountCents: integer("amount_cents").notNull().default(0),
    currency: text("currency").notNull().default("eur"),
    stage: text("stage").notNull().default("qualified"),
    probability: integer("probability").notNull().default(0),
    closeDate: date("close_date", { mode: "string" }),
    nextStep: text("next_step"),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    index("deals_user_stage_idx").on(table.userId, table.stage),
    check("deals_name_check", sql`char_length(${table.name}) between 1 and 200`),
    check("deals_amount_check", sql`${table.amountCents} >= 0`),
    check("deals_currency_check", sql`${table.currency} ~ '^[a-z]{3}$'`),
    check(
      "deals_stage_check",
      sql`${table.stage} in ('qualified', 'proposal', 'negotiation', 'won', 'lost')`,
    ),
    check("deals_probability_check", sql`${table.probability} between 0 and 100`),
    check("deals_next_step_check", sql`char_length(${table.nextStep}) <= 500`),
    check("deals_notes_check", sql`char_length(${table.notes}) <= 5000`),
  ],
);

// Séquences de prospection. Étapes et inscriptions répètent user_id : les clés
// étrangères composées interdisent de mélanger les données de deux utilisateurs.
export const sequences = pgTable(
  "sequences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    goal: text("goal"),
    status: text("status").notNull().default("draft"),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    index("sequences_user_created_idx").on(table.userId, table.createdAt),
    uniqueIndex("sequences_id_user_uidx").on(table.id, table.userId),
    check("sequences_name_check", sql`char_length(${table.name}) between 1 and 120`),
    check("sequences_goal_check", sql`char_length(${table.goal}) <= 500`),
    check(
      "sequences_status_check",
      sql`${table.status} in ('draft', 'active', 'paused', 'archived')`,
    ),
  ],
);

// delay_days : jours depuis l'inscription (cumulés, comme la sortie de l'IA).
export const sequenceSteps = pgTable(
  "sequence_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sequenceId: uuid("sequence_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    type: text("type").notNull(),
    delayDays: integer("delay_days").notNull().default(0),
    subject: text("subject"),
    body: text("body").notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    foreignKey({
      columns: [table.sequenceId, table.userId],
      foreignColumns: [sequences.id, sequences.userId],
      name: "sequence_steps_sequence_owner_fk",
    }).onDelete("cascade"),
    uniqueIndex("sequence_steps_sequence_position_uidx").on(table.sequenceId, table.position),
    check("sequence_steps_position_check", sql`${table.position} between 0 and 11`),
    check("sequence_steps_type_check", sql`${table.type} in ('email', 'linkedin', 'call')`),
    check("sequence_steps_delay_check", sql`${table.delayDays} between 0 and 365`),
    check("sequence_steps_subject_check", sql`char_length(${table.subject}) <= 200`),
    check("sequence_steps_body_check", sql`char_length(${table.body}) between 1 and 5000`),
  ],
);

// Inscription d'un prospect. current_step = position de la prochaine étape ;
// next_run_at = moment où le moteur d'envoi doit la traiter (null = rien de prévu).
export const sequenceEnrollments = pgTable(
  "sequence_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sequenceId: uuid("sequence_id").notNull(),
    prospectId: uuid("prospect_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("active"),
    currentStep: integer("current_step").notNull().default(0),
    nextRunAt: timestamp("next_run_at", { withTimezone: true, mode: "date" }),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true, mode: "date" }),
    gmailThreadId: text("gmail_thread_id"),
    lastError: text("last_error"),
    // Dernière lecture du fil Gmail (réponse, rebond) par le moteur d'envoi.
    replyCheckedAt: timestamp("reply_checked_at", { withTimezone: true, mode: "date" }),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    foreignKey({
      columns: [table.sequenceId, table.userId],
      foreignColumns: [sequences.id, sequences.userId],
      name: "sequence_enrollments_sequence_owner_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.prospectId, table.userId],
      foreignColumns: [prospects.id, prospects.userId],
      name: "sequence_enrollments_prospect_owner_fk",
    }).onDelete("cascade"),
    uniqueIndex("sequence_enrollments_sequence_prospect_uidx").on(
      table.sequenceId,
      table.prospectId,
    ),
    index("sequence_enrollments_status_next_run_idx").on(table.status, table.nextRunAt),
    index("sequence_enrollments_prospect_idx").on(table.prospectId),
    check(
      "sequence_enrollments_status_check",
      sql`${table.status} in ('active', 'paused', 'replied', 'finished', 'unsubscribed', 'error')`,
    ),
    check("sequence_enrollments_step_check", sql`${table.currentStep} between 0 and 12`),
    check("sequence_enrollments_thread_check", sql`char_length(${table.gmailThreadId}) <= 200`),
    check("sequence_enrollments_error_check", sql`char_length(${table.lastError}) <= 500`),
  ],
);

// Journal des envois du moteur. La ligne est posée AVANT l'appel à Gmail :
// l'index unique (enrollment_id, step_position) garantit « au plus une fois ».
// Pas de clé étrangère vers l'inscription : le compte du jour survit à un retrait.
export const sequenceSends = pgTable(
  "sequence_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    enrollmentId: uuid("enrollment_id").notNull(),
    stepPosition: integer("step_position").notNull(),
    status: text("status").notNull().default("pending"),
    gmailMessageId: text("gmail_message_id"),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    uniqueIndex("sequence_sends_enrollment_step_uidx").on(table.enrollmentId, table.stepPosition),
    index("sequence_sends_user_created_idx").on(table.userId, table.createdAt),
    check("sequence_sends_status_check", sql`${table.status} in ('pending', 'sent', 'failed')`),
    check("sequence_sends_step_check", sql`${table.stepPosition} between 0 and 11`),
    check("sequence_sends_message_check", sql`char_length(${table.gmailMessageId}) <= 200`),
  ],
);

// Liste d'opposition par utilisateur : empreinte SHA-256 de l'adresse
// normalisée (pas l'adresse en clair), lue avant inscription et avant envoi.
export const sequenceOptOuts = pgTable(
  "sequence_opt_outs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emailHash: text("email_hash").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("sequence_opt_outs_user_hash_uidx").on(table.userId, table.emailHash),
    check("sequence_opt_outs_hash_check", sql`${table.emailHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

// « Pourquoi maintenant » : SIREN confirmé par l'utilisateur pour un nom
// d'entreprise de ses prospects (clé = lower(btrim(nom))). siren null :
// l'utilisateur a indiqué qu'aucune entreprise proposée ne correspond.
export const companySirens = pgTable(
  "company_sirens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    companyKey: text("company_key").notNull(),
    siren: varchar("siren", { length: 9 }),
    createdAt: createdAt(),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    uniqueIndex("company_sirens_user_key_uidx").on(table.userId, table.companyKey),
    check("company_sirens_siren_check", sql`${table.siren} ~ '^[0-9]{9}$'`),
    check("company_sirens_key_check", sql`length(${table.companyKey}) between 1 and 200`),
  ],
);

// Abonnements Stripe : écrits par le webhook seulement (id = abonnement Stripe).
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: varchar("plan_id", { length: 16 }).notNull(),
    cycle: varchar("cycle", { length: 8 }).notNull(),
    status: varchar("status", { length: 32 }).notNull(),
    customerId: text("customer_id").notNull(),
    trialEnd: timestamp("trial_end", { withTimezone: true, mode: "date" }),
    periodEnd: timestamp("period_end", { withTimezone: true, mode: "date" }),
    eventAt: timestamp("event_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [index("subscriptions_user_idx").on(table.userId)],
);

// Accès offert par l'admin, sans Stripe. Écrit seulement par le chemin admin (rôle lc_auth) ;
// lc_app lit sa propre ligne. « Sans fin » = 9999-12-31 : une seule règle partout, until > now().
export const complimentaryAccess = pgTable("complimentary_access", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  until: timestamp("until", { withTimezone: true, mode: "date" }).notNull(),
  reason: varchar("reason", { length: 200 }),
  grantedBy: uuid("granted_by").notNull(),
  createdAt: createdAt(),
});

export const userProfiles = pgTable(
  "user_profiles",
  {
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
    // Préférences métier qui suivent l'utilisateur (voir account/preferences.server.ts).
    preferences: jsonb("preferences").notNull().default({}),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [
    check(
      "user_profiles_preferences_check",
      sql`jsonb_typeof(${table.preferences}) = 'object' and pg_column_size(${table.preferences}) <= 32768`,
    ),
  ],
);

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
