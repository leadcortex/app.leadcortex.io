-- drizzle/0003_securite_roles_rls.sql

CREATE FUNCTION "public"."app_user_id"() RETURNS uuid
	LANGUAGE sql STABLE
	AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."app_user_id"() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."app_user_id"() TO lc_app;
--> statement-breakpoint
REVOKE ALL ON "users", "auth_accounts", "auth_sessions", "auth_verifications", "sessions", "auth_identities", "prospects", "mail_accounts" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "users", "auth_accounts", "auth_sessions", "auth_verifications", "sessions", "auth_identities" TO lc_auth;
--> statement-breakpoint
GRANT SELECT ON "users" TO lc_app;
--> statement-breakpoint
GRANT UPDATE ("first_name", "last_name", "full_name", "avatar_url", "locale", "updated_at", "last_login_at") ON "users" TO lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "prospects", "mail_accounts" TO lc_app;
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "prospects" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "prospects" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "mail_accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "mail_accounts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "users_auth_all" ON "users" AS PERMISSIVE FOR ALL TO lc_auth USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "users_app_own" ON "users" AS PERMISSIVE FOR ALL TO lc_app USING ("id" = "public"."app_user_id"()) WITH CHECK ("id" = "public"."app_user_id"());
--> statement-breakpoint
CREATE POLICY "prospects_app_own" ON "prospects" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
CREATE POLICY "mail_accounts_app_own" ON "mail_accounts" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
