#!/bin/sh
# infra/postgres/init/01-roles.sh

: "${LC_OWNER_PASSWORD:?}" "${LC_AUTH_PASSWORD:?}" "${LC_APP_PASSWORD:?}"

psql -v ON_ERROR_STOP=1 --no-psqlrc \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v db_name="$POSTGRES_DB" \
  -v owner_password="$LC_OWNER_PASSWORD" \
  -v auth_password="$LC_AUTH_PASSWORD" \
  -v app_password="$LC_APP_PASSWORD" <<'EOSQL'
CREATE ROLE lc_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'owner_password';
CREATE ROLE lc_auth LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'auth_password';
CREATE ROLE lc_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'app_password';

REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

GRANT CONNECT ON DATABASE :"db_name" TO lc_owner, lc_auth, lc_app;
GRANT USAGE ON SCHEMA public TO lc_owner, lc_auth, lc_app;
GRANT CREATE ON DATABASE :"db_name" TO lc_owner;
GRANT CREATE ON SCHEMA public TO lc_owner;
EOSQL
