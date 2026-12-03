-- drizzle/0011_company_directory_droits_rls.sql
-- Annuaire partagé : lisible et enrichissable par l'application, jamais
-- supprimable par elle. La colonne "hidden" (opposition / retrait d'une fiche)
-- ne peut être changée que par le propriétaire de la base (pas de FORCE : le
-- propriétaire garde la main pour traiter une demande de retrait).
-- Retirer une fiche : UPDATE company_directory SET hidden = true
--   WHERE source = 'SIRENE' AND source_id = '<siren>';

REVOKE ALL ON "company_directory" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT ON "company_directory" TO lc_app;
--> statement-breakpoint
GRANT INSERT ON "company_directory" TO lc_app;
--> statement-breakpoint
GRANT UPDATE ("country", "name", "search_name", "domain", "domain_origin", "industry", "industry_code", "city", "postal_code", "region", "employees", "size", "category", "active", "founded_on", "source_url", "use_count", "fetched_at", "updated_at") ON "company_directory" TO lc_app;
--> statement-breakpoint
ALTER TABLE "company_directory" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "company_directory_app_read" ON "company_directory" AS PERMISSIVE FOR SELECT TO lc_app USING (true);
--> statement-breakpoint
CREATE POLICY "company_directory_app_insert" ON "company_directory" AS PERMISSIVE FOR INSERT TO lc_app WITH CHECK ("hidden" = false AND "use_count" = 0);
--> statement-breakpoint
CREATE POLICY "company_directory_app_update" ON "company_directory" AS PERMISSIVE FOR UPDATE TO lc_app USING (true) WITH CHECK (true);
