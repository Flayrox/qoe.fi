import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  describeDevApiPlan,
  planApiRebuild,
  plistNeedsSync,
  renderLaunchdPlist,
} from './dev-api.mjs';

const HOUR = 3_600_000;

describe('planApiRebuild', () => {
  it('reconstruit quand le binaire est absent', () => {
    const plan = planApiRebuild({ sourceNewestMs: 1, binaryMtimeMs: 0 });
    assert.equal(plan.action, 'build');
    assert.equal(plan.reason, 'missing-binary');
    assert.match(describeDevApiPlan(plan), /binaire absent/);
  });

  it('reconstruit quand une source Go est plus récente (cas mesuré du 2026-12-08)', () => {
    const plan = planApiRebuild({ sourceNewestMs: 10 * HOUR, binaryMtimeMs: 9 * HOUR });
    assert.equal(plan.action, 'build');
    assert.equal(plan.reason, 'stale');
  });

  it('ne reconstruit pas un binaire à jour', () => {
    const plan = planApiRebuild({ sourceNewestMs: 9 * HOUR, binaryMtimeMs: 10 * HOUR });
    assert.equal(plan.action, 'skip');
    assert.equal(plan.reason, 'fresh');
    assert.match(describeDevApiPlan(plan), /à jour/);
  });

  it('tolère l’égalité stricte (binaire construit juste après la source)', () => {
    const plan = planApiRebuild({ sourceNewestMs: 10 * HOUR, binaryMtimeMs: 10 * HOUR });
    assert.equal(plan.action, 'skip');
  });

  it('force la reconstruction même à jour', () => {
    const plan = planApiRebuild({ sourceNewestMs: 1, binaryMtimeMs: 10 * HOUR, force: true });
    assert.equal(plan.action, 'build');
    assert.equal(plan.reason, 'forced');
  });

  it('ne reconstruit pas sans source connue (scan vide) mais ne casse pas', () => {
    const plan = planApiRebuild({ sourceNewestMs: 0, binaryMtimeMs: 10 * HOUR });
    assert.equal(plan.action, 'skip');
    assert.equal(plan.reason, 'no-sources');
  });

  it('accepte les arguments par défaut', () => {
    const plan = planApiRebuild();
    assert.deepEqual(plan, { action: 'build', reason: 'missing-binary' });
  });

  it('ne construit pas depuis rien quand allowMissing=false (CI, poste sans launchd)', () => {
    const plan = planApiRebuild({
      sourceNewestMs: 10 * HOUR,
      binaryMtimeMs: 0,
      allowMissing: false,
    });
    assert.equal(plan.action, 'skip');
    assert.equal(plan.reason, 'no-binary');
  });
});

describe('renderLaunchdPlist', () => {
  it('substitue __QOEFI_ROOT__ et __HOME__ dynamiquement', () => {
    const tpl =
      '<string>cd __QOEFI_ROOT__/apps/api && exec __HOME__/.qoefi/bin/qoe-server</string>';
    const rendered = renderLaunchdPlist(tpl, {
      root: '/Users/test/Dev/qoefi',
      home: '/Users/test',
    });
    assert.equal(
      rendered,
      '<string>cd /Users/test/Dev/qoefi/apps/api && exec /Users/test/.qoefi/bin/qoe-server</string>'
    );
  });

  it('détecte un plist désynchronisé après déplacement du dépôt', () => {
    const expected = '<string>cd /Users/test/Dev/qoefi/apps/api</string>';
    const oldInstalled = '<string>cd /Users/test/Desktop/qoefi/apps/api</string>';
    assert.equal(plistNeedsSync(oldInstalled, expected), true);
    assert.equal(plistNeedsSync(null, expected), true);
    assert.equal(plistNeedsSync(expected, expected), false);
  });
});
