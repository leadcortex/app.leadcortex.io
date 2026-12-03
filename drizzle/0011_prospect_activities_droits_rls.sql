-- drizzle/0011_prospect_activities_droits_rls.sql

REVOKE ALL ON "prospect_activities" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "prospect_activities" TO lc_app;
--> statement-breakpoint
ALTER TABLE "prospect_activities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "prospect_activities" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "prospect_activities_app_own" ON "prospect_activities" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
