'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DiscoverShelf } from '@qoe/sdk';
import { SearchOmnibar } from './SearchOmnibar';
import { DiscoverShelves } from './DiscoverShelves';
import { SearchResultsView } from './SearchResultsView';

export interface DiscoverExperienceProps {
  initialQuery?: string;
  initialShelves?: DiscoverShelf[];
}

export function DiscoverExperience({
  initialQuery = '',
  initialShelves = [],
}: DiscoverExperienceProps) {
  const router = useRouter();
  const [activeQuery, setActiveQuery] = useState(initialQuery);

  useEffect(() => {
    setActiveQuery(initialQuery);
  }, [initialQuery]);

  const handleSubmitQuery = useCallback(
    (nextQuery: string) => {
      const normalized = nextQuery.trim();
      setActiveQuery(normalized);
      const nextUrl = normalized ? `/search?q=${encodeURIComponent(normalized)}` : '/search';
      router.replace(nextUrl, { scroll: false });
    },
    [router]
  );

  const handleClear = useCallback(() => {
    setActiveQuery('');
    router.replace('/search', { scroll: false });
  }, [router]);

  const hasActiveQuery = activeQuery.trim().length > 0;

  return (
    <div className="space-y-6 pb-12 font-sans">
      <SearchOmnibar
        activeQuery={activeQuery}
        onSubmitQuery={handleSubmitQuery}
        onClear={handleClear}
      />

      {hasActiveQuery ? (
        <SearchResultsView query={activeQuery} />
      ) : (
        <DiscoverShelves shelves={initialShelves} />
      )}
    </div>
  );
}
