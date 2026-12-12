// =====================================================================
// 🧩 /ui/patterns/[slug] — la fiche d'un pattern
// =====================================================================
// 📖 Même fiche que les blocs (`EntryFiche`) : le registre porte le chemin,
//    la région et le hash de la source, et la page lit le fichier au build.
//    Un pattern vit dans une app, donc il n'a pas d'export public : la
//    fiche le dit au lieu d'afficher un import qui chargerait autre chose.
// =====================================================================

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { t } from '@lingui/core/macro';

import { EntryFiche } from '@/components/ui-pack/EntryFiche';
import { findEntry, patterns } from '@/components/ui-pack/data';

type PageProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return patterns.map((entry) => ({ slug: entry.id }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry || entry.kind !== 'pattern') return { title: 'Pattern not found' };
  return { title: `${entry.title} — Pack UI`, description: entry.summary };
}

export default async function PatternPage({ params }: PageProps) {
  const { slug } = await params;
  const entry = findEntry(slug);
  if (!entry || entry.kind !== 'pattern') notFound();

  return (
    <EntryFiche
      entry={entry}
      listHref="/ui/patterns"
      listLabel={t`Patterns`}
      noImport={t`Ce pattern vit dans une application : aucun export public ne le sert.`}
    />
  );
}
