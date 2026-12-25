#!/usr/bin/env node
// Régénère le miroir Go de la liste des domaines jetables depuis la source
// unique TS (packages/moderation/src/email/disposable-domains.ts).
// Usage : node scripts/sync-disposable-domains.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'packages/moderation/src/email/disposable-domains.ts');
const target = resolve(root, 'apps/api/internal/emailguard/disposable.go');

const raw = readFileSync(source, 'utf8');
const domains = [...new Set([...raw.matchAll(/'([a-z0-9.-]+)'/g)].map((m) => m[1]))].sort();
if (domains.length === 0) {
  throw new Error('Aucun domaine trouvé dans la source TS');
}

const lines = [
  '// Code généré par scripts/sync-disposable-domains.mjs depuis',
  '// packages/moderation/src/email/disposable-domains.ts — ne pas éditer à la main.',
  'package emailguard',
  '',
  'var disposableDomains = map[string]struct{}{',
  ...domains.map((domain) => `\t"${domain}": {},`),
  '}',
  '',
];
writeFileSync(target, lines.join('\n'));
console.log(`disposable.go synchronisé : ${domains.length} domaines`);
