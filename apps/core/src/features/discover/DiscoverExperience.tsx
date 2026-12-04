'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DiscoverShelf } from '@qoe/sdk';
import { SearchOmnibar } from './SearchOmnibar';
import { DiscoverShelves } from './DiscoverShelves';
import { SearchResultsView } from './SearchResultsView';
import { useDiscoverArticleActions, type DiscoverViewerUser } from './useDiscoverArticleActions';

export interface DiscoverExperienceProps {
  initialQuery?: string;
  initialShelves?: DiscoverShelf[];
  isAuthenticated?: boolean;
  currentUser?: DiscoverViewerUser | null;
}

export function DiscoverExperience({
  initialQuery = '',
  initialShelves = [],
  isAuthenticated,
  currentUser,
}: DiscoverExperienceProps) {
  const router = useRouter();
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const actions = useDiscoverArticleActions({ isAuthenticated, currentUser });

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
        <SearchResultsView query={activeQuery} actions={actions} />
      ) : (
        <DiscoverShelves shelves={initialShelves} actions={actions} />
      )}
    </div>
  );
}
