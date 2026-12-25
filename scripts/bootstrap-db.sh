#!/usr/bin/env bash
# First-time setup, run on the k3s node. Creates the Postgres role and database "cookbook"
# in the shared Postgres (default/postgres) and writes secrets/cookbook.env with a database
# password, the sign-in password and the session secret.
# Refuses to run when secrets/cookbook.env already exists. Prints no secrets: read the
# sign-in password (COOKBOOK_PASSWORD) from secrets/cookbook.env afterwards.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ENV_FILE=secrets/cookbook.env
[[ -f "$ENV_FILE" ]] && { echo "bootstrap: $ENV_FILE exists, nothing to do" >&2; exit 0; }
PG="kubectl -n ${PG_NS:-default} exec -i ${PG_TARGET:-deploy/postgres} -- psql -U ${PG_SUPERUSER:-postgres} -v ON_ERROR_STOP=1 -q"
db_pw="$(openssl rand -hex 24)"
session_secret="$(openssl rand -hex 32)"
# Easy to type on a phone: 12 lowercase letters and digits in three groups, without the
# look-alikes (l/1, o/0). About 59 bits, and the server limits wrong guesses.
raw="$(set +o pipefail; LC_ALL=C tr -dc 'abcdefghjkmnpqrstuvwxyz23456789' </dev/urandom | head -c 12)"
[[ ${#raw} -eq 12 ]] || { echo "bootstrap: could not generate a password" >&2; exit 1; }
app_pw="${raw:0:4}-${raw:4:4}-${raw:8:4}"
{
  printf "set log_statement = 'none';\nset log_min_error_statement = 'panic';\n"
  printf 'do $do$ begin\n'
  printf "  if not exists (select from pg_roles where rolname = 'cookbook') then create role cookbook login; end if;\n"
  printf 'end $do$;\n'
  printf "alter role cookbook with login password '%s';\n" "$db_pw"
  printf "select 'create database cookbook owner cookbook' where not exists (select from pg_database where datname = 'cookbook') \\\\gexec\n"
  printf '\\connect cookbook\n'
  printf 'grant all on schema public to cookbook;\n'
} | $PG -d postgres >/dev/null
umask 077
mkdir -p secrets
printf 'DATABASE_URL=postgres://cookbook:%s@postgres.default.svc:5432/cookbook\nCOOKBOOK_PASSWORD=%s\nSESSION_SECRET=%s\n' \
  "$db_pw" "$app_pw" "$session_secret" > "$ENV_FILE"
echo "bootstrap: database ready, wrote $ENV_FILE (the sign-in password is COOKBOOK_PASSWORD in that file)"
