// @vitest-environment jsdom
// MainContentWrapper : le lien d'évitement est rendu une seule fois dans le
// layout racine (`<SkipLink />`), et `<main>` reste la cible focalisable.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

vi.mock('@lingui/core/macro', () => ({
  t: (strings: TemplateStringsArray | string) => String(strings),
}));

import { MAIN_CONTENT_ID, MainContentWrapper } from '../MainContentWrapper';

// Ancrage indépendant du cwd : `pnpm test:coverage` tourne depuis la racine du
// monorepo et `turbo run test` depuis `apps/core` — `CORE_DIR` ne pointe
// donc pas toujours sur l'app. La racine est déduite du fichier de test.
const CORE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

afterEach(() => {
  cleanup();
});

describe('MainContentWrapper — lien d’évitement', () => {
  it('expose un `<main>` focalisable cible du lien racine, sans doublon de lien', () => {
    render(
      <MainContentWrapper>
        <p>contenu</p>
      </MainContentWrapper>
    );

    const main = screen.getByRole('main');
    expect(main.id).toBe(MAIN_CONTENT_ID);
    expect(main.getAttribute('tabindex')).toBe('-1');
    // Le lien d'évitement vit dans le layout racine : un seul par page.
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('garde de source : le layout racine rend le lien avant le contenu', () => {
    const layoutSource = readFileSync(resolve(CORE_DIR, 'src/app/layout.tsx'), 'utf-8');
    expect(layoutSource).toContain('<SkipLink />');
    expect(layoutSource.indexOf('<SkipLink />')).toBeLessThan(layoutSource.indexOf('{children}'));

    const wrapperSource = readFileSync(
      resolve(CORE_DIR, 'src/components/layout/MainContentWrapper.tsx'),
      'utf-8'
    );
    expect(wrapperSource).not.toContain('href="#');
  });
});
