// =====================================================================
// 📦 ui-pack/data — lecture unique du registre
// =====================================================================
// 📖 Le JSON est généré par `pnpm ui:pack --generate` et commité. Il arrive
//    ici par le chemin public (`@qoe/ui/registry`), pas par un fichier
//    relatif : le site lit exactement ce que le paquet livre.
// =====================================================================

import registryJson from '@qoe/ui/registry';

import {
  hrefOf,
  type PackCategory,
  type PackEntry,
  type PackItem,
  type PackRegistry,
} from './types';

export const pack = registryJson as unknown as PackRegistry;

export const primitives: PackEntry[] = pack.entries.filter((entry) => entry.kind === 'primitive');

export const blocs: PackEntry[] = pack.entries.filter((entry) => entry.kind === 'block');

export const patterns: PackEntry[] = pack.entries.filter((entry) => entry.kind === 'pattern');

export const screens: PackEntry[] = pack.entries.filter((entry) => entry.kind === 'screen');

export function categoriesOf(kind: string): PackCategory[] {
  return pack.taxonomy.categories[kind] ?? [];
}

export function categoryLabel(kind: string, category: string): string {
  return categoriesOf(kind).find((item) => item.id === category)?.label ?? category;
}

export function itemOf(entry: PackEntry): PackItem {
  return {
    id: entry.id,
    href: hrefOf(entry, pack.taxonomy.sections),
    title: entry.title,
    summary: entry.summary,
    status: entry.status,
    category: entry.category,
    aliases: entry.aliases,
    usages: entry.usages,
    js: entry.weight.js,
  };
}

export function findEntry(id: string): PackEntry | undefined {
  return pack.entries.find((entry) => entry.id === id);
}
