-- Membre fondateur : date de création du compte pendant la bêta gratuite (null sinon).
-- Droits inchangés (voir 0003) : lc_app lit sa propre ligne (GRANT SELECT + RLS users_app_own)
-- mais ne peut pas écrire cette colonne (UPDATE limité à une liste de colonnes) ; seul lc_auth
-- (Better Auth, à la création du compte) la renseigne.
ALTER TABLE "users" ADD COLUMN "founder_since" timestamp with time zone;
