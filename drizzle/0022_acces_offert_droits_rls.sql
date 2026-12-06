-- drizzle/0022_acces_offert_droits_rls.sql

-- Accès offert : écrit seulement par le chemin admin (rôle lc_auth, après les 4 portes).
-- lc_app lit sa propre ligne, sans la colonne granted_by (identifiant de l'admin).
REVOKE ALL ON "complimentary_access" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT ("user_id", "until", "reason", "created_at") ON "complimentary_access" TO lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "complimentary_access" TO lc_auth;
--> statement-breakpoint
ALTER TABLE "complimentary_access" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "complimentary_access" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "complimentary_access_app_read_own" ON "complimentary_access" AS PERMISSIVE FOR SELECT TO lc_app USING ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
CREATE POLICY "complimentary_access_auth_all" ON "complimentary_access" AS PERMISSIVE FOR ALL TO lc_auth USING (true) WITH CHECK (true);
--> statement-breakpoint
-- Date imposée par la base (même fonction que le journal admin, voir 0020).
CREATE TRIGGER "complimentary_access_stamp" BEFORE INSERT OR UPDATE ON "complimentary_access" FOR EACH ROW EXECUTE FUNCTION "public"."admin_audit_log_stamp"();
