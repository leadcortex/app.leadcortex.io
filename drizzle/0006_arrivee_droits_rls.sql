-- drizzle/0006_arrivee_droits_rls.sql

REVOKE ALL ON "user_profiles", "user_api_keys" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "user_profiles" TO lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "user_api_keys" TO lc_app;
--> statement-breakpoint
ALTER TABLE "user_profiles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_profiles" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_api_keys" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_api_keys" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "user_profiles_app_own" ON "user_profiles" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
CREATE POLICY "user_api_keys_app_own" ON "user_api_keys" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
DO $$
DECLARE
  target regprocedure;
  allowed boolean;
BEGIN
  FOR target, allowed IN
    SELECT p.oid::regprocedure,
           (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)
             OR pg_has_role(current_user, p.proowner, 'USAGE')
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'pg_catalog'
      AND p.proname IN ('lo_creat', 'lo_create', 'lo_open', 'lowrite', 'lo_put', 'lo_from_bytea',
                        'lo_import', 'lo_export', 'lo_unlink', 'lo_truncate', 'lo_truncate64')
  LOOP
    IF allowed THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', target);
    ELSE
      RAISE NOTICE 'Droit insuffisant pour retirer EXECUTE sur % à PUBLIC.', target;
    END IF;
  END LOOP;
END
$$;
