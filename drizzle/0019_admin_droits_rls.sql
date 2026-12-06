-- drizzle/0019_admin_droits_rls.sql

-- Double authentification : réservée au rôle d'authentification, comme auth_accounts.
REVOKE ALL ON "auth_two_factors" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "auth_two_factors" TO lc_auth;
--> statement-breakpoint
-- Journal admin : ajout seulement (date imposée par la base : voir 0020).
-- lc_app ne peut ni modifier ni effacer une ligne.
REVOKE ALL ON "admin_audit_log" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT ON "admin_audit_log" TO lc_app;
--> statement-breakpoint
GRANT INSERT ("actor_id", "session_id", "action", "ip_address") ON "admin_audit_log" TO lc_app;
--> statement-breakpoint
ALTER TABLE "admin_audit_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "admin_audit_log" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "admin_audit_log_app_read_own" ON "admin_audit_log" AS PERMISSIVE FOR SELECT TO lc_app USING ("actor_id" = "public"."app_user_id"());
--> statement-breakpoint
CREATE POLICY "admin_audit_log_app_insert_own" ON "admin_audit_log" AS PERMISSIVE FOR INSERT TO lc_app WITH CHECK ("actor_id" = "public"."app_user_id"());
