import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// 🔒 La sélection pure est couverte par `mobile-nav.test.ts`. Ici on vérifie
// que le composant RÉEL la consomme, qu'il est 100 % unifié (zéro mode Studio
// indigo, zéro double badge certifié) et 100 % @qoe/ui/native + Lucide.
const source = readFileSync(fileURLToPath(new URL('./sidebar.tsx', import.meta.url)), 'utf8');

describe('sidebar mobile unifiée et branchée sur le manifeste', () => {
  it('construit ses entrées avec getMobileNavEntries', () => {
    expect(source).toContain('getMobileNavEntries(isCreatorOrAdmin)');
    expect(source).toContain('label: surface.defaultLabel');
    expect(source).toContain('router.push(surface.path as Href)');
  });

  it('ne recopie ni libellé de navigation ni route de navigation', () => {
    expect(source).not.toMatch(/label:\s*t\(['"`]sidebar\./);
    expect(source).not.toMatch(/defaultLabel:\s*['"`]/);
    expect(source).not.toMatch(/router\.push\(\s*['"`]\//);
  });

  it('est 100 % unifiée sans mode studio indigo ni double badge certifié', () => {
    expect(source).not.toContain('studioMode');
    expect(source).not.toContain('#6366f1');
    expect(source).not.toContain('back_to_reader');
    expect(source).not.toContain('showCertified');
    expect(source).not.toContain('ThemedText');
    expect(source).not.toContain('useTheme');
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
