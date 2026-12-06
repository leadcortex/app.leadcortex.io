#!/usr/bin/env bash
# Lance le serveur de dev sur la base Docker locale (au lieu de Neon), pour tester sans toucher aux vraies données.
# Les variables déjà définies l'emportent sur .env (dotenv ne les écrase pas).
set -e
cd "$(dirname "$0")/.."
set -a; . ./.env.docker.local; set +a
B="127.0.0.1:5433/$POSTGRES_DB"
export MIGRATION_DATABASE_URL="postgres://$POSTGRES_USER:$POSTGRES_PASSWORD@$B"
export DATABASE_URL="postgres://lc_app:$LC_APP_PASSWORD@$B"
export AUTH_DATABASE_URL="postgres://lc_auth:$LC_AUTH_PASSWORD@$B"
export REDIS_URL="redis://:$REDIS_PASSWORD@127.0.0.1:6379"
# Les e-mails partent dans Mailpit (http://localhost:8025), jamais vers une vraie boîte.
export SMTP_HOST=127.0.0.1 SMTP_PORT=1025 SMTP_USER= SMTP_PASS=
export ADMIN_EMAILS="${ADMIN_EMAILS:-local@leadcortex.test}"
exec npm run dev -- --port 3000 --strictPort
