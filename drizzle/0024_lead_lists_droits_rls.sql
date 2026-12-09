-- drizzle/0024_lead_lists_droits_rls.sql

REVOKE ALL ON "lead_lists" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "lead_lists" TO lc_app;
--> statement-breakpoint
ALTER TABLE "lead_lists" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "lead_lists" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "lead_lists_app_own" ON "lead_lists" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
REVOKE ALL ON "lead_list_items" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "lead_list_items" TO lc_app;
--> statement-breakpoint
ALTER TABLE "lead_list_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "lead_list_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "lead_list_items_app_own" ON "lead_list_items" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
