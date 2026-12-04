'use client';

import React from 'react';
import { t } from '@lingui/core/macro';
import { Compass } from 'lucide-react';
import type { DiscoverShelf } from '@qoe/sdk';
import { EmptyState } from '@qoe/ui/empty-state';
import { ShelfRenderer } from './ShelfRenderer';
import {
  useDiscoverArticleActions,
  type DiscoverArticleActions,
} from './useDiscoverArticleActions';

export interface DiscoverShelvesProps {
  shelves: DiscoverShelf[];
  actions?: DiscoverArticleActions;
  isAuthenticated?: boolean;
}

export function DiscoverShelves({ shelves, actions, isAuthenticated }: DiscoverShelvesProps) {
  const localActions = useDiscoverArticleActions(
    actions ? { isAuthenticated: false } : { isAuthenticated }
  );
  const resolvedActions = actions ?? localActions;

  if (!shelves || shelves.length === 0) {
    return (
      <EmptyState
        icon={<Compass className="h-5 w-5" />}
        title={t`Aucune recommandation disponible pour le moment`}
        description={t`Utilisez la barre de recherche ci-dessus pour explorer les articles, pensées et auteurs sur qoefi.`}
      />
    );
  }

  return (
    <div className="space-y-8">
      {shelves.map((shelf) => (
        <ShelfRenderer key={shelf.id} shelf={shelf} actions={resolvedActions} />
      ))}
    </div>
  );
}
