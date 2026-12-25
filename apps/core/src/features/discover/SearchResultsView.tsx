'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import {
  ChevronDown,
  FileText,
  Globe,
  Loader2,
  MessageSquare,
  SearchX,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import {
  useInfiniteArticlesQuery,
  useInfiniteThoughtsQuery,
  useSearchQuery,
  useSemanticSearchQuery,
} from '@qoe/sdk';
import type { QuotedArticleData } from '@qoe/ui';
import { Button } from '@qoe/ui/button';
import { EmptyState } from '@qoe/ui/empty-state';
import { ArticleCard } from '@qoe/ui/cards';
import { Tooltip } from '@qoe/ui/tooltip';
import { UserIdentity, resolvePublicHandle } from '@qoe/ui/ui/UserIdentity';
import { getArticleUrl, routes } from '@qoe/config/routes';
import { ThoughtCard } from '@/components/social/ThoughtCard';
import { getReadingLanguagesAction } from '@/lib/reading-languages';
import {
  hasResultsForTab,
  mergeArticlePages,
  mergeThoughtPages,
  type SearchTab,
} from '@/components/social/search-results';
import {
  useArticleOverlay,
  type OpenArticleInput,
} from '@/components/article-overlay/ArticleOverlayProvider';
import { useThoughtOverlay } from '@/components/thought-overlay/context';
import {
  mapSearchArticleToCard,
  useDiscoverArticleActions,
  type DiscoverArticleActions,
} from './useDiscoverArticleActions';

export interface SearchResultsViewProps {
  query: string;
  actions?: DiscoverArticleActions;
  isAuthenticated?: boolean;
  /** Langues déjà résolues côté serveur (vide = chargement client). */
  discoveryLanguages?: string[];
}

const NO_LANGUAGES: string[] = [];

export function SearchResultsView({
  query,
  actions: providedActions,
  isAuthenticated,
  discoveryLanguages = NO_LANGUAGES,
}: SearchResultsViewProps) {
  const articleOverlay = useArticleOverlay();
  const thoughtOverlay = useThoughtOverlay();
  const localActions = useDiscoverArticleActions(
    providedActions ? { isAuthenticated: false } : { isAuthenticated }
  );
  const actions = providedActions ?? localActions;
  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  // Le filtre est déjà appliqué par le backend ; ce chargement ne sert qu'à
  // l'expliquer. Il est donc non bloquant et échoue en silence (fail-open).
  const [filterLanguages, setFilterLanguages] = useState<string[]>(discoveryLanguages);
  useEffect(() => {
    if (discoveryLanguages.length > 0) return;
    let active = true;
    getReadingLanguagesAction()
      .then((codes) => {
        if (active) setFilterLanguages(codes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [discoveryLanguages]);

  const hasQuery = query.trim().length > 0;

  const base = useSearchQuery(query, 'all', {
    enabled: hasQuery,
    skipThoughts: activeTab === 'thoughts',
    skipArticles: activeTab === 'articles',
  });
  const infiniteArticles = useInfiniteArticlesQuery(query, hasQuery && activeTab === 'articles');
  const infiniteThoughts = useInfiniteThoughtsQuery(query, hasQuery && activeTab === 'thoughts');
  const semantic = useSemanticSearchQuery(query, hasQuery && activeTab === 'semantic');

  if (!hasQuery) return null;

  const pagedThoughts = mergeThoughtPages(infiniteThoughts.data?.pages);
  const thoughts = activeTab === 'thoughts' ? pagedThoughts : base.data?.thoughts || [];
  const users = base.data?.users || [];
  const firstPageArticles = (base.data?.articles || []).filter(
    (art) => !actions.hiddenArticleIds.has(art.id)
  );
  const pagedArticles = mergeArticlePages(infiniteArticles.data?.pages).filter(
    (art) => !actions.hiddenArticleIds.has(art.id)
  );
  const articles = activeTab === 'articles' ? pagedArticles : firstPageArticles;
  const semanticItems = (semantic.data?.items || []).filter(
    (item) => !actions.hiddenArticleIds.has(item.id)
  );

  const counts = {
    thoughts: thoughts.length,
    users: users.length,
    articles: articles.length,
    semantic: semanticItems.length,
  };

  const isLoading =
    activeTab === 'semantic'
      ? semantic.isLoading
      : activeTab === 'articles'
        ? infiniteArticles.isLoading
        : activeTab === 'thoughts'
          ? infiniteThoughts.isLoading
          : base.isLoading;

  const isError =
    activeTab === 'semantic'
      ? semantic.isError
      : activeTab === 'articles'
        ? infiniteArticles.isError
        : activeTab === 'thoughts'
          ? infiniteThoughts.isError
          : base.isError;

  const articleCountLabel = (() => {
    if (activeTab === 'articles') return String(pagedArticles.length);
    if (base.data?.articlesNextCursor) return `${firstPageArticles.length}+`;
    return String(firstPageArticles.length);
  })();

  const thoughtCountLabel = (() => {
    if (activeTab === 'thoughts') return String(pagedThoughts.length);
    if (base.data?.nextCursor) return `${thoughts.length}+`;
    return String(thoughts.length);
  })();

  const showNoResults =
    !hasResultsForTab(activeTab, counts) &&
    !(activeTab === 'articles' && infiniteArticles.hasNextPage) &&
    !(activeTab === 'thoughts' && infiniteThoughts.hasNextPage) &&
    !(activeTab === 'all' && Boolean(base.data?.nextCursor || base.data?.articlesNextCursor));

  return (
    <div className="space-y-4">
      {/* Le backend filtre les contenus ; on rend le choix visible ici aussi. */}
      {filterLanguages.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
          <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <p className="leading-relaxed">
            {t`Résultats de contenus limités à ${filterLanguages
              .map((code) => code.toUpperCase())
              .join(', ')}.`}{' '}
            <Link
              href={routes.feed.settings('appearance')}
              className="font-medium text-foreground underline"
            >
              {t`Modifier mes langues`}
            </Link>
          </p>
        </div>
      )}

      {/* Onglets */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-border/40 pb-2 no-scrollbar">
        <Button
          variant="ghost"
          size="auto"
          spacing="lg"
          onClick={() => setActiveTab('all')}
          className={`rounded-xl py-1.5 text-xs font-semibold hover:bg-transparent ${
            activeTab === 'all'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
          } leading-[16px] justify-normal inline-block `}
        >
          {t`Tous les résultats`}
        </Button>
        <Button
          variant="ghost"
          size="auto"
          spacing="lg"
          onClick={() => setActiveTab('thoughts')}
          className={`items-center rounded-xl py-1.5 text-xs font-semibold hover:bg-transparent ${
            activeTab === 'thoughts'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
          } leading-[16px] justify-normal `}
          iconSize="sm"
        >
          <MessageSquare />
          <span>{t`Pensées (${thoughtCountLabel})`}</span>
        </Button>
        <Button
          variant="ghost"
          size="auto"
          spacing="lg"
          onClick={() => setActiveTab('users')}
          className={`items-center rounded-xl py-1.5 text-xs font-semibold hover:bg-transparent ${
            activeTab === 'users'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
          } leading-[16px] justify-normal `}
          iconSize="sm"
        >
          <UserIcon />
          <span>{t`Profils (${users.length})`}</span>
        </Button>
        <Button
          variant="ghost"
          size="auto"
          spacing="lg"
          onClick={() => setActiveTab('articles')}
          className={`items-center rounded-xl py-1.5 text-xs font-semibold hover:bg-transparent ${
            activeTab === 'articles'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
          } leading-[16px] justify-normal `}
          iconSize="sm"
        >
          <FileText />
          <span>{t`Articles (${articleCountLabel})`}</span>
        </Button>
        <Tooltip content={t`Classement par similarité de sens`}>
          <Button
            variant="ghost"
            size="auto"
            spacing="lg"
            onClick={() => setActiveTab('semantic')}
            className={`items-center rounded-xl py-1.5 text-xs font-semibold hover:bg-transparent ${
              activeTab === 'semantic'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
            } leading-[16px] justify-normal `}
            iconSize="sm"
          >
            <Sparkles />
            <span>
              {semanticItems.length > 0 ? t`Sémantique (${semanticItems.length})` : t`Sémantique`}
            </span>
          </Button>
        </Tooltip>
      </div>

      {/* Chargement */}
      {isLoading && (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      )}

      {/* Erreur */}
      {isError && !isLoading && (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4 text-center text-xs font-semibold text-destructive-text">
          {activeTab === 'semantic'
            ? t`Recherche sémantique indisponible pour le moment. La recherche par mots-clés reste accessible.`
            : t`Une erreur est survenue lors de la recherche.`}
        </div>
      )}

      {/* Résultats */}
      {!isLoading && !isError && (
        <div className="space-y-6">
          {(activeTab === 'all' || activeTab === 'users') && users.length > 0 && (
            <div className="space-y-2">
              <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t`Profils (${users.length})`}
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {users.map((u) => {
                  const handle = resolvePublicHandle({ username: u.slug, subdomain: u.subdomain });
                  const content = (
                    <div className="min-w-0 flex-1">
                      <UserIdentity
                        user={{
                          id: u.id,
                          name: u.name,
                          username: handle || undefined,
                          logoUrl: u.logoUrl,
                          isCertified: u.isCertified,
                        }}
                        size="md"
                        handle="below"
                        interactive="inherit"
                        fallbackName={t`Auteur`}
                      />
                      {u.heroText && (
                        <p className="mt-0.5 line-clamp-1 type-size-xs text-muted-foreground/80">
                          {u.heroText}
                        </p>
                      )}
                    </div>
                  );
                  // Sans handle public, aucun lien : `/id` ne résout pas.
                  return handle ? (
                    <Link
                      key={u.id}
                      href={routes.feed.profile(handle)}
                      className="group flex items-center gap-3 rounded-2xl border border-border/50 bg-card p-3 transition-colors hover:bg-muted/40"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div
                      key={u.id}
                      className="flex items-center gap-3 rounded-2xl border border-border/50 bg-card p-3"
                    >
                      {content}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'thoughts') && (
            <div className="space-y-2">
              {thoughts.length > 0 && (
                <>
                  <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {t`Pensées (${thoughts.length})`}
                  </h3>
                  <div className="divide-y divide-border/30 overflow-hidden rounded-2xl border border-border/50 bg-card">
                    {thoughts.map((thought) => (
                      <ThoughtCard
                        key={thought.id}
                        post={thought}
                        onOpenPost={(id, authorUsername) => {
                          const handle = authorUsername || resolvePublicHandle(thought.author);
                          if (thoughtOverlay) {
                            thoughtOverlay.openThought(id, handle || undefined);
                          } else if (handle) {
                            window.location.href = routes.feed.thought(handle, id);
                          }
                        }}
                        onOpenArticle={(art: QuotedArticleData) => {
                          if (!art?.slug) return;
                          const input: OpenArticleInput = {
                            slug: art.slug,
                            title: art.title,
                            imageUrl: art.imageUrl,
                            isPremium: art.isPremium,
                            author: art.author
                              ? {
                                  id: '',
                                  name: art.author.name,
                                  username: art.author.username || undefined,
                                  subdomain: art.author.subdomain,
                                }
                              : undefined,
                          };
                          if (articleOverlay) {
                            articleOverlay.openArticle(input, { source: 'feed' });
                          } else {
                            window.location.href = getArticleUrl({ slug: art.slug });
                          }
                        }}
                      />
                    ))}
                  </div>
                </>
              )}

              {activeTab === 'thoughts' && infiniteThoughts.hasNextPage && (
                <Button
                  variant="outline"
                  size="auto"
                  spacing="lg"
                  onClick={() => infiniteThoughts.fetchNextPage()}
                  loading={infiniteThoughts.isFetchingNextPage}
                  className="mx-auto mt-2 items-center rounded-xl border-border/50 bg-card py-2 text-xs font-semibold text-foreground hover:bg-muted/40 leading-[16px] justify-normal "
                  iconSize="sm"
                >
                  {!infiniteThoughts.isFetchingNextPage && <ChevronDown />}
                  {t`Charger plus de pensées`}
                </Button>
              )}

              {activeTab === 'all' && base.data?.nextCursor && (
                <Button
                  variant="outline"
                  size="auto"
                  spacing="lg"
                  onClick={() => setActiveTab('thoughts')}
                  className="mx-auto mt-2 items-center rounded-xl border-border/50 bg-card py-2 text-xs font-semibold text-foreground hover:bg-muted/40 leading-[16px] justify-normal "
                  iconSize="sm"
                >
                  <MessageSquare />
                  {t`Parcourir toutes les pensées`}
                </Button>
              )}
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'articles') && (
            <div className="space-y-2">
              {articles.length > 0 && (
                <>
                  <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {t`Articles (${articles.length})`}
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {articles.map((art, idx) => {
                      const cardArticle = mapSearchArticleToCard(art);
                      return (
                        <ArticleCard
                          key={art.id}
                          article={cardArticle}
                          idx={idx}
                          variant="compact"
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
                      );
                    })}
                  </div>
                </>
              )}

              {activeTab === 'articles' &&
                articles.length === 0 &&
                infiniteArticles.hasNextPage && (
                  <p className="px-1 py-2 text-center text-xs text-muted-foreground">
                    {t`Les résultats de cette page sont tous filtrés — continuez pour trouver des articles.`}
                  </p>
                )}

              {activeTab === 'articles' && infiniteArticles.hasNextPage && (
                <Button
                  variant="outline"
                  size="auto"
                  spacing="lg"
                  onClick={() => infiniteArticles.fetchNextPage()}
                  loading={infiniteArticles.isFetchingNextPage}
                  className="mx-auto mt-2 items-center rounded-xl border-border/50 bg-card py-2 text-xs font-semibold text-foreground hover:bg-muted/40 leading-[16px] justify-normal "
                  iconSize="sm"
                >
                  {!infiniteArticles.isFetchingNextPage && <ChevronDown />}
                  {t`Charger plus d'articles`}
                </Button>
              )}

              {activeTab === 'all' && base.data?.articlesNextCursor && (
                <Button
                  variant="outline"
                  size="auto"
                  spacing="lg"
                  onClick={() => setActiveTab('articles')}
                  className="mx-auto mt-2 items-center rounded-xl border-border/50 bg-card py-2 text-xs font-semibold text-foreground hover:bg-muted/40 leading-[16px] justify-normal "
                  iconSize="sm"
                >
                  <FileText />
                  {t`Parcourir tous les articles`}
                </Button>
              )}
            </div>
          )}

          {activeTab === 'semantic' && semanticItems.length > 0 && (
            <div className="space-y-2">
              <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t`Proches par le sens (${semanticItems.length})`}
              </h3>
              <p className="px-1 type-size-xs text-muted-foreground">
                {t`Classement par similarité de sens, indépendamment des mots exacts.`}
              </p>
              <div className="grid gap-2">
                {semanticItems.map((item) => (
                  // spacing="free" : carte p-4, gouttière nulle (space-y-1)
                  <Button
                    size="auto"
                    spacing="free"
                    key={item.id}
                    variant="ghost"
                    block
                    onClick={() =>
                      actions.onOpenArticle({
                        id: item.id,
                        title: item.title,
                        slug: item.slug,
                        isPremium: item.isPremium,
                        createdAt: item.createdAt,
                        author: {
                          id: item.authorId,
                          name: item.authorName,
                          username: null,
                          logoUrl: item.authorLogo,
                        },
                      })
                    }
                    className="flex-col items-start gap-0 space-y-1 rounded-2xl border border-border/50 bg-card p-4 text-left hover:border-border/80 hover:bg-muted/40 justify-normal "
                  >
                    <div className="flex w-full items-start justify-between gap-3">
                      <h4 className="text-sm font-bold text-foreground transition-colors hover:text-primary">
                        {item.title}
                      </h4>
                      <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 type-size-micro font-semibold text-primary">
                        {Math.round(item.score * 100)} %
                      </span>
                    </div>
                    <p className="type-size-xs text-muted-foreground">
                      {item.publisherName ? `${item.publisherName} · ` : ''}
                      {t`${item.readingTime} min`}
                      {item.isPremium ? t` · Premium` : ''}
                    </p>
                  </Button>
                ))}
              </div>
            </div>
          )}

          {showNoResults && (
            <EmptyState
              variant="inline"
              icon={<SearchX />}
              title={
                activeTab === 'semantic'
                  ? t`Aucun article proche par le sens pour « ${query} »`
                  : t`Aucun résultat pour « ${query} »`
              }
              description={t`Vérifiez l'orthographe, essayez des mots-clés plus courts ou effacez la recherche pour retrouver les recommandations.`}
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href="/search">{t`Effacer la recherche`}</Link>
                </Button>
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
