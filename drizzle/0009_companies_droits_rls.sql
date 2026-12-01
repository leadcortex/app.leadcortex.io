-- drizzle/0009_companies_droits_rls.sql

REVOKE ALL ON "companies" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "companies" TO lc_app;
--> statement-breakpoint
ALTER TABLE "companies" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "companies" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "companies_app_own" ON "companies" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
