import { afterEach, describe, expect, it, vi } from 'vitest';

import { safeDomainUrl, safeHttpUrl, safeImageUrl } from '../safe-url';

describe('Stage — URLs contrôlées par le créateur', () => {
  it('accepte HTTPS et HTTP sans identifiants', () => {
    expect(safeHttpUrl('https://qoe.fi/article')).toBe('https://qoe.fi/article');
    expect(safeHttpUrl('http://localhost:3000/a')).toBe('http://localhost:3000/a');
  });

  it('refuse javascript:, data:, file: et les identifiants', () => {
    for (const value of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'https://user:pass@qoe.fi',
      'https://qoe.fi/\nSet-Cookie:x',
      'https://qoe.fi/\\@evil.test',
    ]) {
      expect(safeHttpUrl(value)).toBeNull();
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('n’accepte une image HTTP que vers le poste de développement', () => {
    expect(safeImageUrl('https://cdn.qoe.fi/a.jpg')).toBe('https://cdn.qoe.fi/a.jpg');
    expect(safeImageUrl('http://localhost:3000/a.jpg')).toBe('http://localhost:3000/a.jpg');
    expect(safeImageUrl('http://169.254.169.254/latest/meta-data')).toBeNull();
    expect(safeImageUrl('javascript:alert(1)')).toBeNull();
  });

  it('refuse même le HTTP local dans un build de production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(safeImageUrl('http://localhost:3000/a.jpg')).toBeNull();
    expect(safeImageUrl('https://cdn.qoe.fi/a.jpg')).toBe('https://cdn.qoe.fi/a.jpg');
  });

  it('construit le lien de domaine sans autorité injectable', () => {
    expect(safeDomainUrl('ephe.qoe.fi')).toBe('https://ephe.qoe.fi');
    expect(safeDomainUrl('EPHE.QOE.FI')).toBe('https://ephe.qoe.fi');
    for (const value of [
      'evil.com@qoe.fi',
      'qoe.fi/path',
      'qoe.fi:443',
      'qoe.fi?x=1',
      'qoe.fi#fragment',
      'localhost',
      '',
    ]) {
      expect(safeDomainUrl(value)).toBeNull();
    }
  });
});
