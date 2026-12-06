#!/usr/bin/env bash
# PostgreSQL de TEST local, sans Docker, pour l'exécution honnête des suites Go.
#
# Le cluster vit dans .dev/postgres-test (gitignoré), écoute uniquement sur
# 127.0.0.1:55432 et porte la base qoe_test. Les tests utilisent ce DSN par
# défaut ; TEST_DATABASE_URL reste le mode CI/remote, toujours limité aux bases
# dont le nom finit par _test.
#
# Commandes : start | stop | status | reset
# Variables : QOE_TEST_PG_PORT, QOE_TEST_PG_DATA, QOE_TEST_PG_SOCKET,
#             QOE_TEST_PG_LOG, QOE_TEST_PG_USER, QOE_TEST_PG_DB.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${QOE_TEST_PG_PORT:-55432}"
DATA_DIR="${QOE_TEST_PG_DATA:-$ROOT_DIR/.dev/postgres-test}"
SOCKET_DIR="${QOE_TEST_PG_SOCKET:-$ROOT_DIR/.dev/postgres-test-sock}"
LOG_FILE="${QOE_TEST_PG_LOG:-$ROOT_DIR/.dev/postgres-test.log}"
PGUSER="${QOE_TEST_PG_USER:-qoe}"
PGDATABASE="${QOE_TEST_PG_DB:-qoe_test}"
# Le tri alphabétique de l'API est vérifié avec des titres accentués : la
# collation doit être en_US.UTF-8, pas C (où « Élection » passe après « Festival »).
PG_LOCALE="${QOE_TEST_PG_LOCALE:-en_US.UTF-8}"
DSN="postgresql://${PGUSER}@127.0.0.1:${PORT}/${PGDATABASE}?sslmode=disable"

die() {
  echo "✖ $*" >&2
  exit 1
}

info() {
  echo "• $*"
}

find_pg_bin() {
  if command -v pg_ctl >/dev/null 2>&1; then
    return
  fi
  for dir in /opt/homebrew/opt/postgresql@16/bin /usr/local/opt/postgresql@16/bin; do
    if [ -x "$dir/pg_ctl" ]; then
      PATH="$dir:$PATH"
      export PATH
      return
    fi
  done
  die "pg_ctl introuvable. Installez PostgreSQL 16 (macOS : brew install postgresql@16 pgvector ; Debian/Ubuntu : postgresql-16 postgresql-16-pgvector)."
}

require_locale() {
  locale -a 2>/dev/null | grep -Fxi "$PG_LOCALE" >/dev/null ||
    die "Locale $PG_LOCALE absente. Installez-la (macOS : locale en_US.UTF-8 ; Debian/Ubuntu : locales && locale-gen en_US.UTF-8), ou posez QOE_TEST_PG_LOCALE."
}

require_vector() {
  local sharedir
  sharedir="$(pg_config --sharedir 2>/dev/null || true)"
  [ -n "$sharedir" ] || die "pg_config introuvable : PostgreSQL n'est pas installé correctement."
  [ -f "$sharedir/extension/vector.control" ] ||
    die "pgvector absent ($sharedir/extension/vector.control). macOS : brew install pgvector ; Debian/Ubuntu : postgresql-16-pgvector."
}

validate_names() {
  [[ "$PORT" =~ ^[0-9]+$ ]] || die "QOE_TEST_PG_PORT doit être un numéro de port."
  [[ "$PGUSER" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "QOE_TEST_PG_USER invalide."
  [[ "$PGDATABASE" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "QOE_TEST_PG_DB invalide."
}

is_initialized() {
  [ -f "$DATA_DIR/PG_VERSION" ]
}

is_running() {
  is_initialized && pg_ctl -D "$DATA_DIR" status >/dev/null 2>&1
}

wait_ready() {
  local i
  for i in $(seq 1 80); do
    if pg_isready -h 127.0.0.1 -p "$PORT" -U "$PGUSER" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
  done
  die "PostgreSQL n'a pas répondu sur 127.0.0.1:${PORT}. Journal : $LOG_FILE"
}

init_cluster() {
  is_initialized && return 0
  mkdir -p "$(dirname "$DATA_DIR")" "$SOCKET_DIR"
  info "Initialisation du cluster dans $DATA_DIR"
  	# Locale explicite : évite l'échec macOS « postmaster became multithreaded »
	# et garde la collation attendue par les tests de tri (en_US.UTF-8).
	LC_ALL="$PG_LOCALE" initdb -D "$DATA_DIR" -U "$PGUSER" --auth=trust \
		--encoding=UTF8 --locale="$PG_LOCALE" >/dev/null
}

start() {
  find_pg_bin
  validate_names
  require_vector
  require_locale

  if is_running; then
    info "Cluster déjà démarré sur 127.0.0.1:${PORT}"
  else
    init_cluster
    mkdir -p "$SOCKET_DIR"
    info "Démarrage sur 127.0.0.1:${PORT}"
    LC_ALL="$PG_LOCALE" pg_ctl -D "$DATA_DIR" -l "$LOG_FILE" \
      -o "-p $PORT -k $SOCKET_DIR -c listen_addresses=127.0.0.1" \
      start -w >/dev/null
  fi

  wait_ready

  if ! psql -h 127.0.0.1 -p "$PORT" -U "$PGUSER" -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname = '$PGDATABASE'" | grep -qx 1; then
    info "Création de la base $PGDATABASE"
    createdb -h 127.0.0.1 -p "$PORT" -U "$PGUSER" "$PGDATABASE"
  fi
  psql -h 127.0.0.1 -p "$PORT" -U "$PGUSER" -d "$PGDATABASE" -v ON_ERROR_STOP=1 \
    -c 'SET client_min_messages = warning; CREATE EXTENSION IF NOT EXISTS vector;' >/dev/null

  info "PostgreSQL de test prêt : $DSN"
}

stop() {
  find_pg_bin
  if ! is_initialized; then
    info "Aucun cluster à arrêter (données absentes)."
    return 0
  fi
  if is_running; then
    LC_ALL="$PG_LOCALE" pg_ctl -D "$DATA_DIR" stop -m fast >/dev/null
    info "Cluster arrêté."
  else
    info "Cluster déjà arrêté."
  fi
}

status() {
  find_pg_bin
  validate_names
  if is_running && pg_isready -h 127.0.0.1 -p "$PORT" -U "$PGUSER" >/dev/null 2>&1; then
    info "Cluster démarré sur 127.0.0.1:${PORT}"
    info "DSN : $DSN"
    return 0
  fi
  info "Cluster arrêté."
  return 1
}

reset() {
  find_pg_bin
  validate_names
  if [ "${2:-}" != "--yes" ] && [ "${QOE_TEST_PG_YES:-}" != "1" ]; then
    printf 'Supprimer le cluster de test %s et repartir de zéro ? [y/N] ' "$DATA_DIR"
    read -r answer
    case "$answer" in
      y | Y | yes | YES) ;;
      *) die "Reset annulé." ;;
    esac
  fi
  stop || true
  rm -rf "$DATA_DIR" "$SOCKET_DIR" "$LOG_FILE"
  start
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  reset) reset "$@" ;;
  *)
    echo "Usage : $0 {start|stop|status|reset [--yes]}" >&2
    exit 2
    ;;
esac
