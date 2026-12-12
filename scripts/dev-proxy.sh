#!/usr/bin/env bash
# =============================================================================
# 🧭 dev-proxy.sh — Caddy (:80) + résolveur DNS (*.qoe.test), idempotents
# =============================================================================
# Un seul chemin pour la promesse « http://<tenant>.qoe.test répond » :
#   • Caddy — rechargé s'il tourne, démarré sinon, **jamais bloquant** : le
#     port 80 peut être pris, caddy peut manquer, et l'app reste utilisable
#     via lvh.me:1540x ; un échec s'affiche, il n'arrête rien ;
#   • résolveur — **systématique** : aucun privilège, port 15353, idempotent
#     (une vraie requête DNS dit s'il répond, jamais un port ouvert).
#
# Codes de sortie : 0 = proxy prêt (Caddy tenté, DNS OK) ; 1 = DNS de dev KO.
# Seul le DNS peut faire échouer ce script, parce que lui seul décide si un
# sous-domaine de tenant résout.
#
# Appelé par `pnpm dev`, `scripts/dev-vps.sh` et `scripts/dev-up.sh`. Ce
# contrat est verrouillé par `scripts/lib/dev-proxy.test.mjs` : aucun point
# d'entrée ne doit réimplémenter Caddy ou le DNS de son côté.
# =============================================================================

set -uo pipefail
cd "$(dirname "$0")/.."

C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_RESET=$'\033[0m'
ok()   { echo "${C_GREEN}  ✔ $1${C_RESET}"; }
warn() { echo "${C_YELLOW}  ⚠ $1${C_RESET}"; }

CADDY_LOG="${QOE_CADDY_LOG:-/tmp/caddy-qoefi.log}"

# ── 1. Caddy (:80) — non bloquant ────────────────────────────────────────────
if command -v caddy >/dev/null 2>&1; then
  if pgrep -x caddy >/dev/null 2>&1; then
    if caddy reload --config Caddyfile.dev >"$CADDY_LOG" 2>&1; then
      ok "Caddy rechargé (http://qoe.test, http://hi.qoe.test, http://*.qoe.test → 1540x)"
    else
      warn "Caddy reload a échoué — relance manuelle : caddy run --config Caddyfile.dev"
      tail -3 "$CADDY_LOG" 2>/dev/null | sed 's/^/   /'
    fi
  elif caddy start --config Caddyfile.dev >"$CADDY_LOG" 2>&1; then
    ok "Caddy démarré (http://qoe.test, http://*.qoe.test → 1540x)"
  else
    warn "Caddy n'a pas démarré (port 80 pris ou protégé ?) — http://lvh.me:1540x reste disponible"
    tail -3 "$CADDY_LOG" 2>/dev/null | sed 's/^/   /'
  fi
else
  warn "Caddy non installé — http://lvh.me:1540x reste disponible, mais http://qoe.test nécessite : brew install caddy"
fi

# ── 2. Résolveur DNS de dev — systématique ───────────────────────────────────
echo "→ DNS de dev…"
if bash scripts/dev-dns-up.sh; then
  ok "DNS de dev prêt (*.qoe.test → 127.0.0.1)"
else
  warn "DNS de dev KO — les tenants arbitraires sur qoe.test ne résoudront pas (voir ci-dessus)"
  exit 1
fi
