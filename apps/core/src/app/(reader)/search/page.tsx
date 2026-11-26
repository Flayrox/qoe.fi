import React from 'react';
import { getDiscoverShelvesAction, type DiscoverShelf } from '@qoe/sdk';
import { DiscoverExperience } from '@/features/discover/DiscoverExperience';
import { TrendingWidget } from '@/components/social/TrendingWidget';

export const metadata = {
  title: 'Découvrir & Rechercher | qoefi',
  description:
    'Explorez les articles recommandés, les auteurs certifiés et les sujets tendances sur qoefi.',
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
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
                Découvrir &amp; Rechercher
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Explorez les recommandations, les pensées, les auteurs certifiés et les tendances.
              </p>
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
