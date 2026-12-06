-- drizzle/0020_admin_journal_horodatage.sql

-- Drizzle nomme toutes les colonnes à l'insertion (DEFAULT compris) : le droit
-- par colonne de 0019 ne suffit pas. Droit INSERT sur la table, et la date est
-- imposée par la base : impossible d'antidater ou de postdater une ligne.
REVOKE INSERT ("actor_id", "session_id", "action", "ip_address") ON "admin_audit_log" FROM lc_app;
--> statement-breakpoint
GRANT INSERT ON "admin_audit_log" TO lc_app;
--> statement-breakpoint
CREATE FUNCTION "public"."admin_audit_log_stamp"() RETURNS trigger
	LANGUAGE plpgsql
	AS $$ BEGIN NEW.created_at := now(); RETURN NEW; END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."admin_audit_log_stamp"() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER "admin_audit_log_stamp" BEFORE INSERT ON "admin_audit_log" FOR EACH ROW EXECUTE FUNCTION "public"."admin_audit_log_stamp"();
