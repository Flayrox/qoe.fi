#!/usr/bin/env bash
# Preuve locale de restauration et de retour arrière PostgreSQL.
#
# Portée : cluster local de développement uniquement (127.0.0.1:55432, base
# jetable *_test). Ne touche jamais au VPS de production, ni à la base de dev.
#
# Ce que le script démontre :
#   1. dump pg_dump -Fc d'une base source jetable avec un marqueur ;
#   2. restauration pg_restore dans une base cible vierge ;
#   3. vérification que le marqueur et les lignes sont intacts ;
#   4. simulation d'un mauvais changement (colonne + table parasites) puis
#      retour arrière par restauration du dump : état d'avant retrouvé ;
#   5. durées mesurées et affichées.
set -euo pipefail

DB_HOST="${QOE_LOCAL_PG_HOST:-127.0.0.1}"
DB_PORT="${QOE_LOCAL_PG_PORT:-55432}"
DB_USER="${QOE_LOCAL_PG_USER:-qoe}"
SRC_DB="qoe_restore_src_test"
DST_DB="qoe_restore_dst_test"
BASE_URL="postgresql://${DB_USER}@${DB_HOST}:${DB_PORT}"

for bin in psql pg_dump pg_restore createdb dropdb; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "outil manquant : $bin" >&2
    exit 1
  fi
done

TMP_DIR="$(mktemp -d)"
cleanup() {
  dropdb --if-exists -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$SRC_DB" >/dev/null 2>&1 || true
  dropdb --if-exists -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$DST_DB" >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

dropdb --if-exists -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$SRC_DB" >/dev/null 2>&1 || true
dropdb --if-exists -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$DST_DB" >/dev/null 2>&1 || true
createdb -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$SRC_DB"
createdb -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" "$DST_DB"

psql "${BASE_URL}/${SRC_DB}?sslmode=disable" -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE TABLE restore_probe (
  id serial PRIMARY KEY,
  label text NOT NULL,
  amount_cents integer NOT NULL
);
INSERT INTO restore_probe (label, amount_cents)
SELECT 'ligne-' || g, g * 100 FROM generate_series(1, 1000) g;
SQL

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP="${TMP_DIR}/qoe_restore_${STAMP}.dump"

T0=$(date +%s)
pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -Fc -f "$DUMP" "$SRC_DB"
T1=$(date +%s)
echo "dump: $(basename "$DUMP") ($(du -h "$DUMP" | awk '{print $1}')) en $((T1 - T0)) s"

T2=$(date +%s)
pg_restore -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" --no-owner --no-privileges -d "$DST_DB" "$DUMP"
T3=$(date +%s)
echo "restauration: $((T3 - T2)) s"

GOT="$(psql "${BASE_URL}/${DST_DB}?sslmode=disable" -Atc "SELECT count(*) || ':' || COALESCE(sum(amount_cents), 0) FROM restore_probe")"
EXPECTED="1000:$(psql "${BASE_URL}/${SRC_DB}?sslmode=disable" -Atc "SELECT sum(amount_cents) FROM restore_probe")"
if [ "$GOT" != "$EXPECTED" ]; then
  echo "ÉCHEC restauration : attendu $EXPECTED, obtenu $GOT" >&2
  exit 1
fi
echo "vérification restauration: OK ($GOT)"

# Simulation d'un mauvais déploiement (migration destructive) sur la cible.
psql "${BASE_URL}/${DST_DB}?sslmode=disable" -v ON_ERROR_STOP=1 -q <<'SQL'
ALTER TABLE restore_probe ADD COLUMN bad_migration text;
CREATE TABLE table_parasite (id int);
DELETE FROM restore_probe WHERE id > 900;
SQL

T4=$(date +%s)
psql "${BASE_URL}/${DST_DB}?sslmode=disable" -v ON_ERROR_STOP=1 -q -c 'DROP TABLE restore_probe; DROP TABLE table_parasite;'
pg_restore -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" --no-owner --no-privileges --clean --if-exists -d "$DST_DB" "$DUMP" >/dev/null 2>&1
T5=$(date +%s)
echo "retour arrière (drop + restore): $((T5 - T4)) s"

AFTER="$(psql "${BASE_URL}/${DST_DB}?sslmode=disable" -Atc "SELECT count(*) || ':' || COALESCE(sum(amount_cents), 0) FROM restore_probe")$(psql "${BASE_URL}/${DST_DB}?sslmode=disable" -Atc "SELECT ':' || (SELECT count(*) FROM information_schema.columns WHERE table_name = 'restore_probe' AND column_name = 'bad_migration') || ':' || (SELECT count(*) FROM information_schema.tables WHERE table_name = 'table_parasite')")"
EXPECTED_AFTER="${EXPECTED}:0:0"
if [ "$AFTER" != "$EXPECTED_AFTER" ]; then
  echo "ÉCHEC retour arrière : attendu $EXPECTED_AFTER, obtenu $AFTER" >&2
  exit 1
fi
echo "vérification retour arrière: OK ($AFTER)"
echo "PREUVE LOCALE RESTAURATION/ROLLBACK: SUCCÈS"
