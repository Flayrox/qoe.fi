import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { findTurboSummary, formatStepLine, runDirectoryName, runStamp } from './verify-trace.mjs';

test('runStamp est UTC, trié et sans deux-points', () => {
  const stamp = runStamp(new Date('2026-12-06T05:58:12.345Z'));
  assert.equal(stamp, '2026-12-06T05-58-12Z');
  assert.ok(runStamp(new Date('2026-12-06T06:00:00Z')) > stamp);
});

test('runStamp refuse une date invalide', () => {
  assert.throws(() => runStamp(new Date('pas-une-date')), TypeError);
});

test('runDirectoryName garde un sha court et un repli lisible', () => {
  const date = new Date('2026-12-06T05:58:12.000Z');
  assert.equal(runDirectoryName(date, '0ee941f15a7f'), '2026-12-06T05-58-12Z-0ee941f15');
  assert.equal(runDirectoryName(date, ''), '2026-12-06T05-58-12Z-sans-commit');
});

test('findTurboSummary ne retient que les résumés du run courant', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qoe-turbo-runs-'));
  try {
    const old = join(dir, 'old.json');
    const fresh = join(dir, 'fresh.json');
    writeFileSync(old, '{}');
    writeFileSync(fresh, '{}');
    const now = Date.now();
    utimesSync(old, new Date(now - 60_000), new Date(now - 60_000));
    utimesSync(fresh, new Date(now), new Date(now));

    assert.equal(findTurboSummary(dir, now - 1000), fresh);
    assert.equal(findTurboSummary(join(dir, 'absent'), now), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('formatStepLine nomme le journal et le code de sortie', () => {
  const line = formatStepLine({
    name: 'guard-secrets',
    exitCode: 0,
    durationMs: 1234,
    logFile: 'guard-secrets.log',
  });
  assert.match(line, /guard-secrets\s+ok\s+1\.2s\s+guard-secrets\.log/);
});
