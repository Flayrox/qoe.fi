import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy';

const ORIGINAL_ENV = process.env.QOE_MAINTENANCE_MODE;

beforeEach(() => {
  delete process.env.QOE_MAINTENANCE_MODE;
});

afterEach(() => {
  if (ORIGINAL_ENV === undefined) delete process.env.QOE_MAINTENANCE_MODE;
  else process.env.QOE_MAINTENANCE_MODE = ORIGINAL_ENV;
});

describe('apps/hi proxy - maintenance', () => {
  it('laisse la vitrine intacte hors maintenance', () => {
    const req = new NextRequest('https://hi.qoe.fi/');
    const res = proxy(req);
    expect(res.status).not.toBe(503);
    expect(res.headers.get('x-middleware-rewrite')).toBeNull();
  });

  it('renvoie /maintenance en 503 quand QOE_MAINTENANCE_MODE=1', () => {
    process.env.QOE_MAINTENANCE_MODE = '1';
    const req = new NextRequest('https://hi.qoe.fi/legal/terms');
    const res = proxy(req);
    // /legal est une page utile : elle reste accessible même en maintenance.
    expect(res.headers.get('x-middleware-rewrite')).toBeNull();

    const resHome = proxy(new NextRequest('https://hi.qoe.fi/'));
    expect(resHome.status).toBe(503);
    expect(resHome.headers.get('retry-after')).toBe('3600');
    expect(resHome.headers.get('x-middleware-rewrite')).toContain('/maintenance');
  });

  it('laisse passer /statut, /maintenance et les assets', () => {
    process.env.QOE_MAINTENANCE_MODE = 'on';
    for (const path of [
      '/statut',
      '/maintenance',
      '/hors-ligne',
      '/quoi-de-neuf',
      '/sahara-4-3.jpeg',
    ]) {
      const res = proxy(new NextRequest(`https://hi.qoe.fi${path}`));
      expect(res.status).not.toBe(503);
    }
  });
});
