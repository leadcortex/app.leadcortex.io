-- drizzle/0016_user_preferences.sql

ALTER TABLE "user_profiles" ADD COLUMN "preferences" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_preferences_check" CHECK (jsonb_typeof("user_profiles"."preferences") = 'object' and pg_column_size("user_profiles"."preferences") <= 32768);
