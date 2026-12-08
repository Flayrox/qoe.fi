#!/usr/bin/env bash
# =============================================================================
# 🌐 dev-dns-up.sh — démarre le résolveur DNS de dev, sans doublon
# =============================================================================
# `/etc/hosts` n'a pas de joker : `qoe.test` résout, `jean.qoe.test` non. Caddy
# et l'app tenants servent pourtant ce `Host`. Ce script garantit qu'un
# résolveur répond pour la zone, quel que soit l'état de départ :
#   • déjà actif  → détecté par une VRAIE requête DNS (pas par un port ouvert),
#                   aucun second process, code 0 ;
#   • arrêté      → démarré, attente bornée, vérifié, code 0 ;
#   • panne réelle → message + queue du log + commande de relance, code 1
#                   (jamais avalée : l'appelant peut avertir).
#
# Appelé par `scripts/dev-up.sh` (bloc 4d). Manuel : `pnpm dev:dns`.
# =============================================================================

set -uo pipefail
cd "$(dirname "$0")/.."

PORT="${QOE_DEV_DNS_PORT:-15353}"
LOG="${QOE_DEV_DNS_LOG:-/tmp/qoe-dev-dns.log}"

probe() {
  node scripts/dev-dns.mjs --check --port "$PORT" >/dev/null 2>&1
}

if probe; then
  echo "  ✔ DNS de dev déjà actif (*.qoe.test → 127.0.0.1 sur :$PORT)"
  exit 0
fi

node scripts/dev-dns.mjs --port "$PORT" --quiet >"$LOG" 2>&1 &
pid=$!

for _ in $(seq 1 16); do
  sleep 0.25
  if probe; then
    echo "  ✔ DNS de dev démarré (*.qoe.test → 127.0.0.1 sur :$PORT, pid $pid)"
    if [ ! -f /etc/resolver/test ]; then
      echo "  · /etc/resolver/test absent : macOS ne consulte pas encore ce résolveur (voir pnpm e2e:preflight)"
    fi
    exit 0
  fi
done

echo "  ⚠ DNS de dev KO — un sous-domaine de tenant arbitraire ne résoudra pas" >&2
tail -5 "$LOG" 2>/dev/null | sed 's/^/     /' >&2
echo "     relance : node scripts/dev-dns.mjs --port $PORT" >&2
exit 1
