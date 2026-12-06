#!/usr/bin/env bash
# Base PostgreSQL de test persistante, totalement séparée de la base dev.
#
# `up`/`down`/`reset` délèguent au provisionnement local sans Docker
# (scripts/db-local.sh) : cluster éphémère dans .dev, port 55432, pgvector.
# `migrate`/`status`/`test` utilisent le DSN de test documenté.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_DATABASE_URL="${TEST_DATABASE_URL:-postgresql://${TEST_POSTGRES_USER:-qoe}@127.0.0.1:55432/${TEST_POSTGRES_DB:-qoe_test}?sslmode=disable}"

assert_test_database_url() {
  database="$(printf '%s' "$TEST_DATABASE_URL" | sed 's/[?].*$//' | sed 's#^.*/##')"
  database_lower="$(printf '%s' "$database" | tr '[:upper:]' '[:lower:]')"
  case "$database_lower" in
    *_test) ;;
    *)
      echo "Refus: TEST_DATABASE_URL doit cibler une base *_test (cible: $database)" >&2
      exit 1
      ;;
  esac
}

case "${1:-}" in
  up)
    bash "$ROOT_DIR/scripts/db-local.sh" start
    ;;
  down)
    bash "$ROOT_DIR/scripts/db-local.sh" stop
    ;;
  reset)
    bash "$ROOT_DIR/scripts/db-local.sh" reset
    ;;
  migrate)
    assert_test_database_url
    (cd "$ROOT_DIR/apps/api" && DATABASE_URL="$TEST_DATABASE_URL" go run ./cmd/migrate -dir sql/migrations up)
    ;;
  status)
    assert_test_database_url
    (cd "$ROOT_DIR/apps/api" && DATABASE_URL="$TEST_DATABASE_URL" go run ./cmd/migrate -dir sql/migrations status)
    ;;
  test)
    assert_test_database_url
    "$0" up
    "$0" migrate
    (cd "$ROOT_DIR/apps/api" &&
      TEST_DATABASE_URL="$TEST_DATABASE_URL" QOE_TEST_DB_RESET=1 go test -p 1 -count=1 ./...)
    ;;
  *)
    echo "Usage: $0 {up|down|reset|migrate|status|test}" >&2
    exit 2
    ;;
esac
