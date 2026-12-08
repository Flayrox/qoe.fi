import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { describeDevApiPlan, planApiRebuild } from './dev-api.mjs';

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
