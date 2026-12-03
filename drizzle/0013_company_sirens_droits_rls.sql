-- drizzle/0013_company_sirens_droits_rls.sql

REVOKE ALL ON "company_sirens" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "company_sirens" TO lc_app;
--> statement-breakpoint
ALTER TABLE "company_sirens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "company_sirens" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "company_sirens_app_own" ON "company_sirens" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
