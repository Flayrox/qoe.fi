'use client';

import React from 'react';
import type { DiscoverShelf } from '@qoe/sdk';
import { DiscoverExperience } from '@/features/discover/DiscoverExperience';

export function SearchFeed({
  initialQuery = '',
  initialShelves = [],
}: {
  initialQuery?: string;
  initialShelves?: DiscoverShelf[];
}) {
  return <DiscoverExperience initialQuery={initialQuery} initialShelves={initialShelves} />;
}
