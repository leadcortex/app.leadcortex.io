-- drizzle/0028_tasks_deals_droits_rls.sql

-- Clés étrangères composées : une tâche ou une affaire ne peut viser qu'un
-- prospect ou une entreprise du même utilisateur. SET NULL limité à la colonne
-- visée (PostgreSQL 15+), user_id reste intact.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_prospect_owner_fk" FOREIGN KEY ("prospect_id", "user_id") REFERENCES "public"."prospects"("id", "user_id") ON DELETE SET NULL ("prospect_id");
--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_prospect_owner_fk" FOREIGN KEY ("prospect_id", "user_id") REFERENCES "public"."prospects"("id", "user_id") ON DELETE SET NULL ("prospect_id");
--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_company_owner_fk" FOREIGN KEY ("company_id", "user_id") REFERENCES "public"."companies"("id", "user_id") ON DELETE SET NULL ("company_id");
--> statement-breakpoint
REVOKE ALL ON "tasks" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "tasks" TO lc_app;
--> statement-breakpoint
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tasks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tasks_app_own" ON "tasks" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
REVOKE ALL ON "deals" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "deals" TO lc_app;
--> statement-breakpoint
ALTER TABLE "deals" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "deals" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "deals_app_own" ON "deals" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
