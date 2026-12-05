'use client';

import React from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import { ArrowUpRight, Compass, Sparkles, Users } from 'lucide-react';
import type { DiscoverShelf, DiscoverShelfKind } from '@qoe/sdk';
import { Button } from '@qoe/ui/button';
import { Carousel, CarouselItem } from '@qoe/ui/carousel';
import { ArticleCard } from '@qoe/ui/cards';
import { UserIdentity, resolvePublicHandle } from '@qoe/ui/ui/UserIdentity';
import { routes } from '@qoe/config/routes';
import {
  mapDiscoverArticleToCard,
  useDiscoverArticleActions,
  type DiscoverArticleActions,
} from './useDiscoverArticleActions';

export interface ShelfRendererProps {
  shelf: DiscoverShelf;
  actions?: DiscoverArticleActions;
  isAuthenticated?: boolean;
}

type ShelfSectionProps = {
  shelf: DiscoverShelf;
  actions: DiscoverArticleActions;
};

function ArticleCarouselShelf({ shelf, actions }: ShelfSectionProps) {
  const articles = (shelf.articles ?? []).filter((hit) => !actions.hiddenArticleIds.has(hit.id));
  if (articles.length === 0) return null;

  const isOutOfBubble = shelf.kind === 'out_of_bubble';

  return (
    <section aria-labelledby={`shelf-${shelf.id}`} className="space-y-3">
      <div className="flex flex-col gap-1 px-1">
        <div className="flex items-center gap-2">
          {isOutOfBubble && <Compass className="h-4 w-4 text-primary shrink-0" />}
          {shelf.kind === 'because_you_liked' && (
            <Sparkles className="h-4 w-4 text-primary shrink-0" />
          )}
          <h2
            id={`shelf-${shelf.id}`}
            className="text-base font-bold tracking-tight text-foreground"
          >
            {shelf.title}
          </h2>
        </div>

        {shelf.kind === 'because_you_liked' && shelf.anchor && (
          <Button
            type="button"
            variant="ghost"
            size="auto"
            spacing="md"
            onClick={() =>
              actions.onOpenArticle({
                id: shelf.anchor!.id,
                title: shelf.anchor!.title,
                slug: shelf.anchor!.slug ?? undefined,
              })
            }
            className="inline-flex w-fit items-center rounded-full border border-border/60 bg-muted/40 py-1 text-xs! font-normal! text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <span>{t`Parce que vous avez aimé « ${shelf.anchor.title} »`}</span>
            {shelf.anchor.slug && <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />}
          </Button>
        )}
      </div>

      <Carousel label={shelf.title} trackClassName="pb-2">
        {articles.map((hit, idx) => {
          const cardArticle = mapDiscoverArticleToCard(hit);
          return (
            <CarouselItem key={hit.id} className="w-[290px] sm:w-[320px]">
              <ArticleCard
                article={cardArticle}
                idx={idx}
                variant="compact"
                discovery={isOutOfBubble}
                dbUser={actions.currentUser ?? undefined}
                isFollowed={actions.isAuthorFollowed(cardArticle.author.id)}
                handleFollowToggle={actions.handleFollowToggle}
                isBookmarked={actions.isArticleBookmarked(cardArticle)}
                handleBookmarkToggle={actions.handleBookmarkToggle}
                onHideArticle={actions.onHideArticle}
                onLikeToggle={actions.onLikeToggle}
                onRepostToggle={actions.onRepostToggle}
                onOpenArticle={actions.onOpenArticle}
                onOpenProfile={actions.onOpenProfile}
              />
            </CarouselItem>
          );
        })}
      </Carousel>
    </section>
  );
}

function SuggestedCreatorsShelf({ shelf }: ShelfSectionProps) {
  const creators = shelf.creators ?? [];
  if (creators.length === 0) return null;

  return (
    <section aria-labelledby={`shelf-${shelf.id}`} className="space-y-3">
      <div className="flex items-center gap-2 px-1">
        <Users className="h-4 w-4 text-primary shrink-0" />
        <h2 id={`shelf-${shelf.id}`} className="text-base font-bold tracking-tight text-foreground">
          {shelf.title}
        </h2>
      </div>

      <Carousel label={shelf.title} trackClassName="pb-2">
        {creators.map((creator) => {
          const handle = resolvePublicHandle(creator);
          if (!handle) return null;
          return (
            <CarouselItem key={creator.id} className="w-[240px] sm:w-[260px]">
              <Link
                href={routes.feed.profile(handle)}
                className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-border/50 bg-card p-4 transition-colors hover:border-border/80 hover:bg-muted/30"
              >
                <div className="min-w-0">
                  <UserIdentity
                    user={{
                      id: creator.id,
                      name: creator.name,
                      username: creator.username,
                      subdomain: creator.subdomain,
                      logoUrl: creator.logoUrl,
                      isCertified: creator.isCertified,
                    }}
                    size="md"
                    handle="below"
                    interactive="inherit"
                  />
                </div>

                {creator.heroText && (
                  <p className="line-clamp-2 text-xs text-muted-foreground">{creator.heroText}</p>
                )}

                {creator.recentArticleTitle && (
                  <p className="line-clamp-1 border-t border-border/40 pt-2 text-[11px] font-medium text-foreground/80">
                    {creator.recentArticleTitle}
                  </p>
                )}
              </Link>
            </CarouselItem>
          );
        })}
      </Carousel>
    </section>
  );
}

const SHELF_REGISTRY: Record<DiscoverShelfKind, React.ComponentType<ShelfSectionProps>> = {
  out_of_bubble: ArticleCarouselShelf,
  because_you_liked: ArticleCarouselShelf,
  topic_carousel: ArticleCarouselShelf,
  suggested_creators: SuggestedCreatorsShelf,
};

export function ShelfRenderer({ shelf, actions, isAuthenticated }: ShelfRendererProps) {
  const localActions = useDiscoverArticleActions(
    actions ? { isAuthenticated: false } : { isAuthenticated }
  );
  const resolvedActions = actions ?? localActions;
  const Component = SHELF_REGISTRY[shelf.kind];
  if (!Component) {
    return null;
  }
  return <Component shelf={shelf} actions={resolvedActions} />;
}
