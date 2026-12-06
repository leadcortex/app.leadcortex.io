-- drizzle/0017_account_suppression_droits.sql

-- Suppression de compte (RGPD) : lc_app ne peut effacer que sa propre ligne
-- (politique users_app_own) ; les autres tables suivent par ON DELETE CASCADE.
GRANT DELETE ON "users" TO lc_app;
