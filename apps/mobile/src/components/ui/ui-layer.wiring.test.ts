import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  UI_LAB_COMPONENTS,
  UI_LAB_SECTIONS,
  UI_LAB_SIGNATURE_COMPONENTS,
  UI_LAB_STATES,
  UI_LAB_TEXT_SCALES,
} from '../../features/dev/ui-lab-catalog';

const MOBILE_SRC = resolve(__dirname, '../..');
const REPO_ROOT = resolve(MOBILE_SRC, '../../..');
const NATIVE_UI_DIR = resolve(REPO_ROOT, 'packages/ui/src/native');

function walk(dir: string, predicate: (file: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walk(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

function read(path: string): string {
  return readFileSync(path, 'utf8');
}

describe('couche UI mobile — règle de centralisation', () => {
  const screenFiles = [
    ...walk(join(MOBILE_SRC, 'features'), (f) => f.endsWith('.tsx') && !f.includes('__tests__')),
    ...walk(join(MOBILE_SRC, 'app'), (f) => f.endsWith('.tsx')),
  ];

  it('aucun écran n’importe de primitive brute depuis react-native', () => {
    const offenders: string[] = [];
    for (const file of screenFiles) {
      const source = read(file);
      const imports = source.match(/import\s*\{([^}]+)\}\s*from\s*'react-native'/gs) ?? [];
      for (const block of imports) {
        const names = block.match(/\b(TextInput|ActivityIndicator|Switch)\b/g);
        if (names) offenders.push(`${relative(MOBILE_SRC, file)}: ${names.join(', ')}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('aucun écran n’utilise l’ancien bouton local supprimé', () => {
    const offenders = screenFiles.filter((file) => {
      const source = read(file);
      return /components\/ui\/button|from ['"]\.\/button['"]/.test(source);
    });
    expect(offenders).toEqual([]);
  });

  it('les écrans migrés consomment la couche partagée', () => {
    const migrated = [
      'features/feed/feed-screen.tsx',
      'features/explore/explore-screen.tsx',
      'features/article/article-screen.tsx',
      'features/notifications/notifications-screen.tsx',
      'features/messages/messages-screen.tsx',
      'features/messages/conversation-screen.tsx',
      'features/profile/profile-screen.tsx',
      'features/profile/follow-list-screen.tsx',
      'features/compose/compose-screen.tsx',
      'features/library/library-screen.tsx',
      'features/history/history-screen.tsx',
      'features/settings/settings-ui.tsx',
      'features/auth/login-screen.tsx',
      'features/auth/add-account-modal.tsx',
      'app/settings/edit-profile.tsx',
      'app/settings/account.tsx',
      'app/settings/accounts.tsx',
      'app/settings/privacy.tsx',
      'app/settings/data.tsx',
      'app/settings/security.tsx',
      'app/settings/language.tsx',
    ];
    const missing = migrated.filter((rel) => {
      const source = read(join(MOBILE_SRC, rel));
      return !/from ['"](?:@\/components\/ui|@qoe\/ui\/native)['"]/.test(source);
    });
    expect(missing).toEqual([]);
  });

  it('les éléments signature restent présents dans le mobile', () => {
    const files = walk(join(MOBILE_SRC, 'components'), (f) => f.endsWith('.tsx'))
      .map(read)
      .join('\n');
    expect(files).toContain('LiquidTabBar');
    expect(files).toContain('DynamicMorphingHeader');
    expect(files).toContain('CustomSubHeader');
    expect(files).toContain('LiquidElasticButton');
    expect(files).toContain('ActionSheet');
    const reader = walk(join(MOBILE_SRC, 'components/article/native'), (f) => f.endsWith('.tsx'));
    expect(reader.length).toBeGreaterThan(0);
  });
});

describe('labo UI — catalogue complet', () => {
  it('couvre tous les composants et helpers exportés par @qoe/ui/native', () => {
    const files = walk(NATIVE_UI_DIR, (f) => f.endsWith('.tsx') || f.endsWith('.ts')).filter(
      (f) => !f.includes('__tests__') && !f.endsWith('index.ts')
    );
    const exported = new Set<string>();
    for (const file of files) {
      const source = read(file);
      for (const match of source.matchAll(/^export (?:function|const)\s+(\w+)/gm)) {
        exported.add(match[1]);
      }
    }
    expect(exported.size).toBeGreaterThan(20);
    const missing = [...exported].filter(
      (name) => !(UI_LAB_COMPONENTS as readonly string[]).includes(name)
    );
    expect(missing).toEqual([]);
  });

  it('déclare toutes les sections, tous les états et toutes les tailles de texte', () => {
    expect(UI_LAB_SECTIONS).toContain('boutons');
    expect(UI_LAB_SECTIONS).toContain('champs');
    expect(UI_LAB_SECTIONS).toContain('listes');
    expect(UI_LAB_SECTIONS).toContain('retours');
    expect(UI_LAB_SECTIONS).toContain('signature');
    for (const state of [
      'normal',
      'pressed',
      'disabled',
      'error',
      'loading',
      'light',
      'dark',
      'text-scale',
    ]) {
      expect(UI_LAB_STATES).toContain(state);
    }
    expect(UI_LAB_TEXT_SCALES).toEqual([0.9, 1, 1.1, 1.25]);
    expect(UI_LAB_SIGNATURE_COMPONENTS).toContain('LiquidTabBar');
    expect(UI_LAB_SIGNATURE_COMPONENTS).toContain('DynamicMorphingHeader');
  });

  it('la route labo, l’accès Réglages dev et la documentation existent', () => {
    const lab = read(join(MOBILE_SRC, 'app/dev/ui-lab.tsx'));
    expect(lab).toContain('__DEV__');
    expect(lab).toContain('NativeUIProvider');
    expect(lab).toContain('UI_LAB_STATES');
    expect(lab).toContain('UI_LAB_TEXT_SCALES');
    for (const state of ['pressed', 'disabled', 'loading', 'error', 'highContrast']) {
      expect(lab).toContain(state);
    }
    const settings = read(join(MOBILE_SRC, 'app/settings/index.tsx'));
    expect(settings).toContain('__DEV__');
    expect(settings).toContain('/dev/ui-lab');
    const layout = read(join(MOBILE_SRC, 'app/_layout.tsx'));
    expect(layout).toContain('dev/ui-lab');
    const guide = read(resolve(REPO_ROOT, 'apps/mobile/UI-GUIDE.md'));
    expect(guide).toContain('@qoe/ui/native');
    expect(guide).toMatch(/Tout nouveau composant mobile passe/);
    expect(guide).toContain('/dev/ui-lab');
    expect(guide).toContain('LiquidTabBar');
    expect(guide).toContain('DynamicMorphingHeader');
  });
});

function stripComments(source: string): string {
  return source.replace(
    /('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/.*$/gm,
    (match, str?: string) => (str !== undefined ? str : '')
  );
}

function isTestFile(file: string): boolean {
  return (
    file.includes('__tests__') ||
    file.endsWith('.test.ts') ||
    file.endsWith('.test.tsx') ||
    file.endsWith('.spec.ts') ||
    file.endsWith('.spec.tsx')
  );
}

// Allowlist stricte des couleurs hex brutes (presets du sélecteur de couleur publication).
const ALLOWED_HEX_BY_FILE: Record<string, ReadonlySet<string>> = {
  'features/studio/settings/settings-helpers.ts': new Set([
    '#EE4B2B',
    '#10B981',
    '#3B82F6',
    '#D946EF',
    '#F59E0B',
    '#3F3F46',
  ]),
};

describe('gardes CI mobile v2 — zéro couche legacy ni constante codée en dur', () => {
  const sourceFiles = walk(
    MOBILE_SRC,
    (f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !isTestFile(f)
  );

  it('Garde 1 : 0 import expo-symbols / SymbolView', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const code = stripComments(read(file));
      if (/\bexpo-symbols\b|\bSymbolView\b/.test(code)) {
        offenders.push(relative(MOBILE_SRC, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('Garde 2 : 0 import @expo/vector-icons', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const code = stripComments(read(file));
      if (/@expo\/vector-icons/.test(code)) {
        offenders.push(relative(MOBILE_SRC, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('Garde 3 : 0 import ThemedText / ThemedView / hooks/use-theme / components/thought/avatar / react-native-liquid-glassmorphism', () => {
    const forbidden =
      /\bThemedText\b|\bThemedView\b|hooks\/use-theme|components\/thought\/avatar|\breact-native-liquid-glassmorphism\b|\bAdaptiveGlassView\b|progressive-blur-vignette/;
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const code = stripComments(read(file));
      const match = code.match(forbidden);
      if (match) {
        offenders.push(`${relative(MOBILE_SRC, file)}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("Garde 4 : 0 'fr-FR' codé en dur", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const code = stripComments(read(file));
      if (/['"]fr-FR['"]/.test(code)) {
        offenders.push(relative(MOBILE_SRC, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('Garde 5 : 0 couleur hex brute hors presets documentés du picker couleur publication', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const rel = relative(MOBILE_SRC, file);
      // Exclut le bundle HTML WebView généré automatiquement (contient du CSS vendor minifié).
      if (rel.endsWith('.generated.ts')) continue;
      const allowed = ALLOWED_HEX_BY_FILE[rel];
      const code = stripComments(read(file));
      const matches = code.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
      for (const hex of matches) {
        if (!allowed?.has(hex.toUpperCase())) {
          offenders.push(`${rel}: ${hex}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
