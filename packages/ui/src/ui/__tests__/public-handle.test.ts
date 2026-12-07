// =====================================================================
// 🧪 public-handle — la règle de handle doit rester appelable côté serveur
// =====================================================================
// `resolvePublicHandle` vivait dans `UserIdentity.tsx` (`'use client'`).
// La page serveur `/:username/thought/:id` l'appelait pour ses métadonnées
// et sa redirection canonique : Next levait « Attempted to call
// resolvePublicHandle() from the server but resolvePublicHandle is on the
// client » et la pensée rendait l'écran d'erreur. Ce test verrouille les
// deux moitiés du contrat : la règle, et le fait que son module reste
// neutre (aucune directive `'use client'`).
// =====================================================================

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { resolvePublicHandle } from '../public-handle';

describe('resolvePublicHandle', () => {
  it('préfère le username, sans @ ni espaces', () => {
    expect(resolvePublicHandle({ username: '@camille' })).toBe('camille');
    expect(resolvePublicHandle({ username: '  camille  ' })).toBe('camille');
  });

  it('retombe sur le subdomain média quand le username est absent', () => {
    expect(resolvePublicHandle({ username: null, subdomain: 'media-clair' })).toBe('media-clair');
  });

  it('ne fabrique jamais de handle : entrée vide → chaîne vide', () => {
    expect(resolvePublicHandle(null)).toBe('');
    expect(resolvePublicHandle({})).toBe('');
    expect(resolvePublicHandle({ username: '', subdomain: '' })).toBe('');
  });

  it('son module reste neutre : aucun `use client` (sinon serveur interdit)', () => {
    const source = readFileSync(path.join(process.cwd(), 'src/ui/public-handle.ts'), 'utf8');
    expect(source.trimStart().startsWith("'use client'")).toBe(false);
  });
});
