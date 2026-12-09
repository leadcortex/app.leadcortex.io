-- drizzle/0032_sequences_envoi_droits_rls.sql

-- Journal des envois : lc_app lit, pose et met à jour ses lignes ; jamais d'effacement
-- (le plafond du jour ne doit pas pouvoir être remis à zéro).
REVOKE ALL ON "sequence_sends" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "sequence_sends" TO lc_app;
--> statement-breakpoint
ALTER TABLE "sequence_sends" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sequence_sends" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "sequence_sends_app_own" ON "sequence_sends" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
-- Liste d'opposition : lecture et ajout seulement (une opposition ne se retire pas depuis l'application).
REVOKE ALL ON "sequence_opt_outs" FROM PUBLIC, lc_auth, lc_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "sequence_opt_outs" TO lc_app;
--> statement-breakpoint
ALTER TABLE "sequence_opt_outs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sequence_opt_outs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "sequence_opt_outs_app_own" ON "sequence_opt_outs" AS PERMISSIVE FOR ALL TO lc_app USING ("user_id" = "public"."app_user_id"()) WITH CHECK ("user_id" = "public"."app_user_id"());
--> statement-breakpoint
-- Moteur d'envoi : la seule lecture hors utilisateur. Le propriétaire (qui crée la
-- fonction) lit les inscriptions ; la fonction ne renvoie que des identifiants
-- d'utilisateurs, ensuite chaque traitement repasse par withUser et la RLS.
CREATE POLICY "sequence_enrollments_owner_jobs" ON "sequence_enrollments" AS PERMISSIVE FOR SELECT TO CURRENT_USER USING (true);
--> statement-breakpoint
CREATE FUNCTION "public"."sequence_due_user_ids"(p_now timestamptz, p_limit integer)
	RETURNS SETOF uuid
	LANGUAGE sql STABLE SECURITY DEFINER
	SET search_path = pg_catalog, public
	AS $$
		SELECT e.user_id
		FROM public.sequence_enrollments e
		WHERE e.status = 'active'
			AND (
				e.next_run_at <= p_now
				OR (e.gmail_thread_id IS NOT NULL
					AND (e.reply_checked_at IS NULL OR e.reply_checked_at <= p_now - interval '1 hour'))
			)
		GROUP BY e.user_id
		ORDER BY min(e.next_run_at) NULLS LAST
		LIMIT least(greatest(p_limit, 1), 500)
	$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."sequence_due_user_ids"(timestamptz, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public"."sequence_due_user_ids"(timestamptz, integer) TO lc_app;
