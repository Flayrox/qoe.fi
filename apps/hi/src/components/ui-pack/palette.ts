// =====================================================================
// ⌘K — l'index du pack, d'une seule source
// =====================================================================
// 📖 La palette ne tient aucune liste : composants, blocs, tokens et règles
//    viennent du registre (`@qoe/ui/registry`), lui-même produit depuis
//    `tokens.css`, `contract.ts` et les sources. Ajouter un token ou un bloc
//    le fait apparaître sans toucher à ce fichier.
// =====================================================================

import { t } from '@lingui/core/macro';

import { blocs, categoryLabel, pack, patterns, primitives, screens } from './data';
import type { PaletteGroup, PaletteItem } from './types';

/** Famille de tokens → ancre de la page Fondations. */
const FAMILY_ANCHOR: Record<string, string> = {
  colors: 'couleurs',
  type: 'typographie',
  density: 'densites',
  radius: 'rayons',
  shadow: 'ombres',
  layers: 'couches',
  motion: 'mouvement',
  sizes: 'espacements',
};

function familyLabel(family: string): string {
  switch (family) {
    case 'colors':
      return t`Couleurs`;
    case 'type':
      return t`Typographie`;
    case 'density':
      return t`Densités`;
    case 'radius':
      return t`Rayons`;
    case 'shadow':
      return t`Ombres`;
    case 'layers':
      return t`Couches`;
    case 'motion':
      return t`Mouvement`;
    case 'sizes':
      return t`Espacements`;
    default:
      return family;
  }
}

/** Les groupes de la palette, dans l'ordre d'affichage. */
export function paletteGroups(): PaletteGroup[] {
  const pages: PaletteItem[] = [
    {
      label: t`Fondations`,
      hint: t`Tokens, rayons, ombres, contrat`,
      href: '/ui/fondations',
      icon: 'page',
    },
    {
      label: t`Blocs`,
      hint: t`Sections prêtes à composer une page`,
      href: '/ui/blocs',
      icon: 'page',
    },
    {
      label: t`Patterns`,
      hint: t`Assemblages réels, choisis par règle dans les apps`,
      href: '/ui/patterns',
      icon: 'page',
    },
    {
      label: t`Écrans`,
      hint: t`Une fiche par fichier de route, dans cinq familles`,
      href: '/ui/ecrans',
      icon: 'page',
    },
    {
      label: t`Statut`,
      hint: t`Complétude des fiches`,
      href: '/ui/status',
      icon: 'page',
    },
  ];

  const components: PaletteItem[] = primitives.map((entry) => ({
    label: entry.title,
    hint: categoryLabel(entry.kind, entry.category),
    href: `/ui/primitives/${entry.id}`,
    icon: 'component',
    badge: t`Composant`,
  }));

  const blocks: PaletteItem[] = blocs.map((entry) => ({
    label: entry.title,
    hint: entry.path.split('/').pop() ?? entry.path,
    href: `/ui/blocs/${entry.id}`,
    icon: 'block',
    badge: t`Bloc`,
  }));

  // Un pattern est une ligne comme une autre : il vient du registre, donc
  // une source ajoutée apparaît ici sans modifier ce fichier.
  const patternItems: PaletteItem[] = patterns.map((entry) => ({
    label: entry.title,
    hint: entry.path.split('/').pop() ?? entry.path,
    href: `/ui/patterns/${entry.id}`,
    icon: 'pattern',
    badge: t`Pattern`,
  }));

  const screenItems: PaletteItem[] = screens.map((entry) => ({
    label: entry.title,
    hint: `${entry.route ?? entry.path} · ${categoryLabel(entry.kind, entry.category)}`,
    href: `/ui/ecrans/${entry.id}`,
    icon: 'screen',
    badge: t`Écran`,
  }));

  const tokens: PaletteItem[] = pack.foundations.tokens.map((token) => ({
    label: token.name,
    hint: `${familyLabel(token.family)} · ${token.value}`,
    href: `/ui/fondations#${FAMILY_ANCHOR[token.family] ?? 'contrat'}`,
    icon: 'token',
    badge: familyLabel(token.family),
  }));

  const rules: PaletteItem[] = pack.foundations.contract.rules.map((rule) => ({
    label: rule.name,
    hint: t`Règle du contrat`,
    href: '/ui/fondations#contrat',
    icon: 'rule',
    badge: t`Règle`,
  }));

  return [
    { heading: t`Pages`, items: pages },
    { heading: t`Composants`, items: components },
    { heading: t`Blocs`, items: blocks },
    { heading: t`Patterns`, items: patternItems },
    { heading: t`Écrans`, items: screenItems },
    { heading: t`Tokens`, items: tokens },
    { heading: t`Règles`, items: rules },
  ].filter((group) => group.items.length > 0);
}
