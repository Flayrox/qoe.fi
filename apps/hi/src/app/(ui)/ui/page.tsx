// =====================================================================
// 🧱 /ui — le catalogue, groupé par catégorie
// =====================================================================

import type { Metadata } from 'next';

import { t } from '@lingui/core/macro';

import { PackCatalog } from '@/components/ui-pack/PackCatalog';
import { PackPalette } from '@/components/ui-pack/PackPalette';
import { paletteGroups } from '@/components/ui-pack/palette';
import {
  blocs,
  categoriesOf,
  itemOf,
  pack,
  patterns,
  primitives,
  screens,
} from '@/components/ui-pack/data';
import type { PackItem } from '@/components/ui-pack/types';

// Métadonnées en anglais : elles sont lues par les robots, et la copie
// française visible vit dans les macros Lingui. La garde i18n compte les
// littéraux de `title`/`description` comme de la copie.
export const metadata: Metadata = {
  title: 'Pack UI — components',
  description:
    'The qoe.fi UI pack: components measured from source, with props, tokens and real usage.',
};

export default function PackIndexPage() {
  const categories = categoriesOf('primitive');
  const stable = primitives.filter((entry) => entry.status === 'stable').length;
  const { tokens, contract } = pack.foundations;

  // Les fondations ne sont pas un composant : carte à part, même liste, donc
  // trouvables par la recherche du catalogue.
  const foundationsItem: PackItem = {
    id: 'fondations',
    href: '/ui/fondations',
    title: t`Fondations`,
    summary: t`Couleurs, typographie, densités, rayons, ombres et règles du contrat, lus dans tokens.css et contract.ts.`,
    status: 'stable',
    category: 'fondations',
    aliases: [
      'fondations',
      'tokens',
      'couleurs',
      'typographie',
      'espacements',
      'rayons',
      'ombres',
      'contrat',
      'focus',
      'foundations',
    ],
    usages: 0,
    js: 0,
    footer: `${tokens.length} ${t`tokens`} · ${contract.rules.length} ${t`règles`}`,
  };

  // Un index, plusieurs types (D4) : un bloc et un bouton sont deux lignes de
  // la même liste, donc de la même recherche. Les catégories de blocs et de
  // patterns portent un préfixe : « composition » et « article » existent
  // dans les deux grilles, et deux groupes de même id fusionneraient.
  const items = [
    foundationsItem,
    ...primitives.map(itemOf),
    ...blocs.map((entry) => ({ ...itemOf(entry), category: `bloc-${entry.category}` })),
    ...patterns.map((entry) => ({ ...itemOf(entry), category: `pattern-${entry.category}` })),
    ...screens.map((entry) => ({ ...itemOf(entry), category: `ecran-${entry.category}` })),
  ];
  const allCategories = [
    { id: 'fondations', label: t`Fondations` },
    ...categories,
    ...categoriesOf('block').map((category) => ({ ...category, id: `bloc-${category.id}` })),
    ...categoriesOf('pattern').map((category) => ({ ...category, id: `pattern-${category.id}` })),
    ...categoriesOf('screen').map((category) => ({ ...category, id: `ecran-${category.id}` })),
  ];

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <header className="mb-10 max-w-2xl">
        <p className="text-xs tracking-widest text-muted-foreground uppercase">
          {t`Référence interne`}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Pack UI</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {t`Chaque fiche est produite depuis le code : exports, props, tokens et poids sont mesurés, jamais recopiés.`}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {primitives.length} {t`composants`} · {blocs.length} {t`blocs`} · {patterns.length}{' '}
          {t`patterns`} · {screens.length} {t`écrans`} · {stable} {t`stables`} ·{' '}
          {allCategories.length - 1} {t`catégories`}
        </p>
      </header>

      <div className="mb-6">
        <PackPalette groups={paletteGroups()} />
      </div>

      <PackCatalog items={items} categories={allCategories} />
    </main>
  );
}
