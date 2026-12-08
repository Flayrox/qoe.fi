// Verrou de convention Next 16 : l'interception de requêtes doit vivre dans
// `src/proxy.ts` et exporter `proxy`.
//
// Mesuré le 2026-12-08 : `apps/core|studio|admin` gardaient un
// `middleware.ts` **racine** alors que leur app est sous `src/`. Next 16.5 le
// compile (manifeste dev : une entrée `/`) mais ne l'exécute pas — sans une
// seule erreur : `localhost:15402/home` répondait 200 au lieu de rediriger
// vers `lvh.me`, la session n'était plus rafraîchie, et les gardes studio/admin
// ne s'appliquaient plus. `apps/tenants` (déjà migré) canonicalisait, lui.
// Le déplacement du fichier et le renommage de l'export suffisent à restaurer
// le comportement : d'où ce test, qui échoue si la convention régresse en
// silence.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Apps Next dont l'interception porte une règle (canonicalisation, session, gardes). */
const APPS = ['core', 'studio', 'admin', 'tenants'];

/** Hôte vers lequel chaque app canonicalise `localhost`/`127.0.0.1` en dev. */
const CANONICAL_HOSTS = {
  core: 'lvh.me',
  studio: 'studio.lvh.me',
  admin: 'admin.lvh.me',
};

const sourceOf = (app, relative) => readFileSync(path.join(ROOT, 'apps', app, relative), 'utf8');

describe('convention Next 16 — src/proxy.ts', () => {
  for (const app of APPS) {
    it(`${app} : proxy déclaré dans src/proxy.ts, aucun middleware.ts racine`, () => {
      assert.equal(
        existsSync(path.join(ROOT, 'apps', app, 'middleware.ts')),
        false,
        `${app} : un middleware.ts racine est inerte quand l'app vit sous src/ — renommer en src/proxy.ts`
      );
      assert.equal(
        existsSync(path.join(ROOT, 'apps', app, 'src', 'proxy.ts')),
        true,
        `${app} : src/proxy.ts manquant`
      );
      assert.match(
        sourceOf(app, 'src/proxy.ts'),
        /export\s+(async\s+)?function\s+proxy\s*\(|export\s+default\s+(async\s+)?function\s+proxy\s*\(/,
        `${app} : l'export doit s'appeler « proxy » (l'export « middleware » est déprécié)`
      );
    });
  }

  for (const [app, host] of Object.entries(CANONICAL_HOSTS)) {
    it(`${app} : canonicalise localhost vers ${host}`, () => {
      const source = sourceOf(app, 'src/proxy.ts');
      assert.match(source, /localhost/, `${app} : aucune règle pour localhost`);
      assert.ok(
        source.includes(host),
        `${app} : l'hôte canonique ${host} doit être nommé dans la canonicalisation`
      );
    });
  }
});
