// Verrou de contrat : un seul chemin pour la promesse « *.qoe.test répond ».
//
// Mesuré le 2026-12-08 : trois points d'entrée, trois promesses. `pnpm dev`
// (turbo seul) ne démarrait ni Caddy ni le résolveur, `dev:vps` ne démarrait
// que Caddy, et `dev:up` était le seul à démarrer les deux — en exigeant
// Docker. Un sous-domaine de tenant ne résolvait donc que sur le flux qui ne
// tourne pas sur cette machine.
//
// `scripts/dev-proxy.sh` porte désormais Caddy (non bloquant) et le résolveur
// (systématique). Ce test échoue si un point d'entrée cesse d'y passer, s'il
// réimplémente Caddy de son côté, ou si le script partagé perd une moitié.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const read = (relative) => readFileSync(path.join(ROOT, relative), 'utf8');

/** Points d'entrée qui doivent tous déléguer au script partagé. */
const ENTRYPOINTS = [
  { name: 'pnpm dev (package.json)', file: 'package.json' },
  { name: 'scripts/dev-vps.sh', file: 'scripts/dev-vps.sh' },
  { name: 'scripts/dev-up.sh', file: 'scripts/dev-up.sh' },
];

describe('contrat dev-proxy.sh — un seul chemin pour *.qoe.test', () => {
  for (const entrypoint of ENTRYPOINTS) {
    it(`${entrypoint.name} passe par scripts/dev-proxy.sh`, () => {
      assert.match(
        read(entrypoint.file),
        /scripts\/dev-proxy\.sh/,
        `${entrypoint.name} ne démarre plus Caddy + le résolveur : il doit appeler scripts/dev-proxy.sh`
      );
    });
  }

  it('pnpm dev garde le proxy non bloquant', () => {
    const scripts = JSON.parse(read('package.json')).scripts;
    assert.ok(scripts.dev, 'script « dev » absent');
    assert.match(
      scripts.dev,
      /dev-proxy\.sh\s*\|\|\s*true/,
      'le proxy doit rester non bloquant dans `pnpm dev` (Caddy peut manquer, le port 80 peut être pris)'
    );
    assert.match(scripts.dev, /turbo run dev/, '`pnpm dev` doit continuer de lancer les apps');
  });

  it('le script partagé porte les deux moitiés, dans le bon contrat', () => {
    const source = read('scripts/dev-proxy.sh');
    assert.match(source, /caddy reload --config Caddyfile\.dev/, 'Caddy rechargé quand il tourne');
    assert.match(
      source,
      /caddy start --config Caddyfile\.dev/,
      'Caddy démarré quand il est absent'
    );
    assert.match(source, /warn "Caddy/, 'un échec Caddy doit avertir sans arrêter');
    assert.match(
      source,
      /scripts\/dev-dns-up\.sh/,
      'le résolveur passe par le démarrage idempotent'
    );
    assert.match(source, /exit 1/, 'seul le DNS de dev peut faire échouer le script');
  });

  it('aucun point d’entrée ne réimplémente Caddy ni le DNS', () => {
    const up = read('scripts/dev-up.sh');
    assert.doesNotMatch(
      up,
      /caddy (run|start|reload)/,
      'dev-up.sh ne doit plus piloter Caddy lui-même'
    );
    assert.doesNotMatch(
      up,
      /scripts\/dev-dns-up\.sh/,
      'dev-up.sh ne doit plus appeler le DNS directement'
    );
    const vps = read('scripts/dev-vps.sh');
    assert.doesNotMatch(
      vps,
      /caddy (run|start|reload)/,
      'dev-vps.sh ne doit plus piloter Caddy lui-même'
    );
  });
});
