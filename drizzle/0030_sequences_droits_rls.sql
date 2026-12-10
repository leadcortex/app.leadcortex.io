-- drizzle/0030_sequences_droits_rls.sql

-- Mêmes droits que prospects : lc_app seul, lignes de l'utilisateur courant.
REVOKE ALL ON "sequences" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sequences" TO lc_app;
--> statement-breakpoint
ALTER TABLE "sequences" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sequences" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "sequences_app_own" ON "sequences" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
REVOKE ALL ON "sequence_steps" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sequence_steps" TO lc_app;
--> statement-breakpoint
ALTER TABLE "sequence_steps" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sequence_steps" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "sequence_steps_app_own" ON "sequence_steps" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
REVOKE ALL ON "sequence_enrollments" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sequence_enrollments" TO lc_app;
--> statement-breakpoint
ALTER TABLE "sequence_enrollments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sequence_enrollments" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "sequence_enrollments_app_own" ON "sequence_enrollments" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
