import React from 'react';
import { msg } from '@lingui/core/macro';
import { getTranslate } from '@qoe/i18n';
import { getDiscoverShelvesAction, type DiscoverShelf } from '@qoe/sdk';
import { DiscoverExperience } from '@/features/discover/DiscoverExperience';
import { TrendingWidget } from '@/components/social/TrendingWidget';

// Les clés `getTranslate` doivent être visibles de l'extracteur : des
// descripteurs `msg` au niveau module les inscrivent au catalogue sans les
// traduire à l'import (contrairement à un `t` de module).
const SEARCH_COPY = {
  title: msg`Découvrir & Rechercher | qoefi`,
  description: msg`Explorez les articles recommandés, les auteurs certifiés et les sujets tendances sur qoefi.`,
  heading: msg`Découvrir & Rechercher`,
  subtitle: msg`Explorez les recommandations, les pensées, les auteurs certifiés et les tendances.`,
};

export async function generateMetadata() {
  const t = await getTranslate();
  return {
    title: t(SEARCH_COPY.title.id),
    description: t(SEARCH_COPY.description.id),
  };
}

interface SearchPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const t = await getTranslate();
  const resolvedParams = await searchParams;
  const initialQuery = resolvedParams?.q || '';

  let initialShelves: DiscoverShelf[] = [];
  if (!initialQuery.trim()) {
    try {
      const res = await getDiscoverShelvesAction();
      if (res.ok) {
        initialShelves = res.data.shelves ?? [];
      }
    } catch {
      initialShelves = [];
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Colonne Principale (Discover + Search) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-border/40">
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {t(SEARCH_COPY.heading.id)}
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">{t(SEARCH_COPY.subtitle.id)}</p>
            </div>
          </div>
          <DiscoverExperience initialQuery={initialQuery} initialShelves={initialShelves} />
        </div>

        {/* Colonne Latérale (Trending Widget) */}
        <div className="lg:col-span-4 space-y-6 hidden lg:block">
          <TrendingWidget />
        </div>
      </div>
    </div>
  );
}
