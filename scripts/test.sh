#!/usr/bin/env bash
# Runs the server tests against a throwaway Postgres in Docker, then removes it.
# Never points at a real database: the tests drop and recreate their tables.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
NAME="cookbook-test-pg-$$"
PORT="${TEST_PG_PORT:-55439}"
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=test -e POSTGRES_DB=cookbook_test \
  -p "127.0.0.1:${PORT}:5432" postgres:16-alpine >/dev/null
for _ in $(seq 1 60); do
  docker exec "$NAME" psql -U postgres -d cookbook_test -c 'select 1' >/dev/null 2>&1 && break
  sleep 0.5
done
TEST_DATABASE_URL="postgres://postgres:test@127.0.0.1:${PORT}/cookbook_test" npm test -w server
