// =====================================================================
// 🧭 ExploreScreen — Découverte + recherche (articles, pensées, comptes)
// =====================================================================
// Sans requête : étagères /v1/discover (articles + créateurs).
// Avec requête : onglets Articles (/search/articles), Pensées
// (/search/thoughts) et Comptes (/v1/users/search). Debounce 300 ms.
// Tous les éléments viennent de la couche partagée (@qoe/ui/native).
// =====================================================================

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  NativeButton,
  NativeDivider,
  NativeEmptyState,
  NativeErrorState,
  NativeListRow,
  NativeLoadingState,
  NativePageHeader,
  NativeScreen,
  NativeSearchField,
  NativeSegmentedControl,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

type ArticleHit = {
  id?: string;
  title?: string;
  slug?: string;
  publisherId?: string;
  subdomain?: string;
  publisherName?: string;
};

type SearchTab = 'articles' | 'thoughts' | 'users';

export function ExploreScreen() {
  const { palette } = useNativeTheme();
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = typeof params.q === 'string' ? params.q : '';
  const [input, setInput] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [tab, setTab] = useState<SearchTab>('articles');

  // Lien de tag depuis une pensée : /explore?q=... préremplit la recherche.
  useEffect(() => {
    if (typeof params.q === 'string') {
      setInput(params.q);
    }
  }, [params.q]);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(input.trim()), 300);
    return () => clearTimeout(id);
  }, [input]);

  const hasQuery = debounced.length > 0;

  // Découverte (sans requête) : étagères éditoriales et créateurs.
  const discover = useQuery({
    queryKey: ['discover'],
    queryFn: async () => {
      const res = await apiClient.getDiscover();
      if (!res.ok) throw new Error(res.error);
      return res.data.shelves;
    },
    enabled: !hasQuery,
  });

  // Tendances (sans requête) : GET /v1/feed/trending — pensées engagées sur
  // 7 jours. Aucun endpoint dédié aux hashtags : on les dérive des tags des
  // pensées tendance (affichés comme tels, sans prétendre à un classement serveur).
  const trendingQuery = useQuery({
    queryKey: ['feed', 'trending', 20],
    queryFn: async () => {
      const res = await apiClient.getTrendingFeed({ limit: 20 });
      if (!res.ok) throw new Error(res.error);
      return res.data.items ?? [];
    },
    enabled: !hasQuery,
    staleTime: 60_000,
  });

  const trendingPosts = useMemo(
    () => (trendingQuery.data ?? []).map((slice) => slice.targetPost).filter(Boolean),
    [trendingQuery.data]
  );

  const trendingTags = useMemo(() => {
    const counts = new Map<string, number>();
    const addTag = (raw: string) => {
      const tag = raw.replace(/^#/, '').trim();
      if (!tag) return;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    };
    for (const post of trendingPosts) {
      for (const tag of post.tags ?? []) addTag(tag);
      for (const match of post.content.matchAll(/#([\p{L}\p{N}_]{2,40})/gu)) {
        addTag(match[1]);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([tag]) => tag);
  }, [trendingPosts]);

  const articlesQuery = useQuery({
    queryKey: ['search', 'articles', debounced],
    queryFn: async () => {
      const res = await apiClient.searchArticles(debounced);
      if (!res.ok) throw new Error(res.error);
      return res.data.hits as ArticleHit[];
    },
    enabled: hasQuery && tab === 'articles',
  });

  const thoughtsQuery = useInfiniteQuery({
    queryKey: ['search', 'thoughts', debounced],
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
      const res = await apiClient.searchThoughts(debounced, {
        limit: 30,
        ...(pageParam ? { cursor: pageParam } : {}),
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: hasQuery && tab === 'thoughts',
  });

  const thoughtHits = useMemo(
    () => thoughtsQuery.data?.pages.flatMap((page) => page.thoughts ?? []) ?? [],
    [thoughtsQuery.data]
  );

  const usersQuery = useQuery({
    queryKey: ['search', 'users', debounced],
    queryFn: async () => {
      const res = await apiClient.searchUsers(debounced, { limit: 30 });
      if (!res.ok) throw new Error(res.error);
      return res.data ?? [];
    },
    enabled: hasQuery && tab === 'users',
  });

  const searchIcon = (
    <SymbolView
      name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
      size={17}
      tintColor={palette.textSecondary}
      weight="regular"
    />
  );
  const chevron = (
    <SymbolView
      name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
      size={14}
      tintColor={palette.textTertiary}
      weight="regular"
    />
  );
  const searchOffIcon = (
    <SymbolView
      name={{ ios: 'doc.text.magnifyingglass', android: 'search_off', web: 'search_off' }}
      size={32}
      tintColor={palette.textSecondary}
      weight="regular"
    />
  );

  const openArticle = (hit: ArticleHit) => {
    if (!hit.slug || !hit.publisherId) return;
    router.push({
      pathname: '/article/[slug]',
      params: { slug: hit.slug, publisherId: hit.publisherId },
    });
  };

  const activeIsPending =
    tab === 'articles'
      ? articlesQuery.isPending
      : tab === 'thoughts'
        ? thoughtsQuery.isPending
        : usersQuery.isPending;
  const activeIsError =
    tab === 'articles'
      ? articlesQuery.isError
      : tab === 'thoughts'
        ? thoughtsQuery.isError
        : usersQuery.isError;
  const activeIsFetching =
    tab === 'articles'
      ? articlesQuery.isFetching
      : tab === 'thoughts'
        ? thoughtsQuery.isFetching
        : usersQuery.isFetching;
  const refetchActive = () => {
    if (tab === 'articles') void articlesQuery.refetch();
    else if (tab === 'thoughts') void thoughtsQuery.refetch();
    else void usersQuery.refetch();
  };
  const isSearching = hasQuery && activeIsFetching;

  return (
    <NativeScreen edges={['top']}>
      <NativePageHeader title={t('explore.title', 'Explorer')} />

      <View style={styles.searchWrap}>
        <NativeSearchField
          value={input}
          onChangeText={setInput}
          placeholder={t('explore.placeholder', 'Rechercher articles, pensées, comptes…')}
          accessibilityLabel={t('explore.search_label', 'Rechercher sur Qoe')}
          clearAccessibilityLabel={t('common.clear', 'Effacer')}
          icon={searchIcon}
          loading={isSearching}
        />
      </View>

      {hasQuery ? (
        <View style={styles.tabsWrap}>
          <NativeSegmentedControl<SearchTab>
            options={[
              { key: 'articles', label: t('explore.tab_articles', 'Articles') },
              { key: 'thoughts', label: t('explore.tab_thoughts', 'Pensées') },
              { key: 'users', label: t('explore.tab_users', 'Comptes') },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      ) : null}

      {!hasQuery ? (
        trendingQuery.isPending && discover.isPending ? (
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        ) : (
          <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
            {trendingPosts.length > 0 ? (
              <View style={styles.shelf}>
                <NativeText variant="subheading" style={styles.shelfTitle}>
                  {t('explore.trending_title', 'Tendances')}
                </NativeText>
                {trendingPosts.map((post, index) => (
                  <View key={post.id}>
                    {index > 0 ? <NativeDivider inset={16} /> : null}
                    <NativeListRow
                      label={post.content}
                      description={`@${post.author?.username || post.author?.name || 'qoe'}${
                        post.likeCount > 0 ? ` · ${post.likeCount} j’aime` : ''
                      }`}
                      onPress={() =>
                        router.push({ pathname: '/thought/[id]', params: { id: post.id } })
                      }
                      showChevron={false}
                      right={chevron}
                    />
                  </View>
                ))}
                {trendingTags.length > 0 ? (
                  <View style={styles.tagsWrap}>
                    {trendingTags.map((tag) => (
                      <NativeButton
                        key={tag}
                        label={`#${tag}`}
                        onPress={() => setInput(tag)}
                        variant="secondary"
                        size="sm"
                        accessibilityLabel={t(
                          'explore.trending_tag',
                          'Rechercher le hashtag {tag}',
                          { tag }
                        )}
                      />
                    ))}
                  </View>
                ) : null}
                {trendingTags.length > 0 ? (
                  <NativeText variant="caption" tone="secondary" style={styles.trendingNote}>
                    {t('explore.trending_note', 'Hashtags dérivés des pensées tendance.')}
                  </NativeText>
                ) : null}
              </View>
            ) : null}
            {discover.isPending ? (
              <NativeLoadingState label={t('common.loading', 'Chargement...')} />
            ) : discover.isError ? (
              <NativeErrorState
                message={t('explore.discover_error', 'Découverte indisponible')}
                onRetry={() => void discover.refetch()}
                retryLabel={t('common.retry', 'Réessayer')}
              />
            ) : (discover.data ?? []).length === 0 ? (
              trendingPosts.length === 0 ? (
                <NativeEmptyState
                  icon={
                    <SymbolView
                      name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
                      size={32}
                      tintColor={palette.textSecondary}
                      weight="regular"
                    />
                  }
                  message={t(
                    'explore.hint',
                    'Recherchez des articles, pensées et comptes sur Qoe.'
                  )}
                />
              ) : null
            ) : (
              (discover.data ?? []).map((shelf) => (
                <View key={`${shelf.kind}-${shelf.id}`} style={styles.shelf}>
                  <NativeText variant="subheading" style={styles.shelfTitle}>
                    {shelf.title}
                  </NativeText>
                  {(shelf.articles ?? []).slice(0, 5).map((article, index) => (
                    <View key={article.id}>
                      {index > 0 ? <NativeDivider inset={16} /> : null}
                      <NativeListRow
                        label={article.title}
                        description={article.publisher?.name || article.author?.name || undefined}
                        onPress={() =>
                          openArticle({
                            slug: article.slug,
                            publisherId: article.publisher?.id,
                          })
                        }
                        showChevron={false}
                        right={chevron}
                      />
                    </View>
                  ))}
                  {(shelf.creators ?? []).slice(0, 5).map((creator, index) => (
                    <View key={creator.id}>
                      {(shelf.articles?.length ?? 0) > 0 || index > 0 ? (
                        <NativeDivider inset={16} />
                      ) : null}
                      <NativeListRow
                        label={creator.name || `@${creator.username}`}
                        description={`@${creator.username}${
                          creator.subscribersCount > 0
                            ? ` · ${creator.subscribersCount} ${t('profile.subscribers', 'abonnés')}`
                            : ''
                        }`}
                        onPress={() =>
                          router.push({
                            pathname: '/user/[username]',
                            params: { username: creator.username },
                          })
                        }
                        showChevron={false}
                        right={chevron}
                      />
                    </View>
                  ))}
                </View>
              ))
            )}
          </ScrollView>
        )
      ) : activeIsPending ? (
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      ) : activeIsError ? (
        <NativeErrorState
          message={t('explore.error', 'Recherche indisponible')}
          onRetry={refetchActive}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : tab === 'articles' ? (
        (articlesQuery.data ?? []).length === 0 ? (
          <NativeEmptyState
            icon={searchOffIcon}
            message={t('explore.no_results', 'Aucun article trouvé pour cette recherche.')}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
            {(articlesQuery.data ?? []).map((hit, index) => (
              <View key={hit.id ?? hit.slug ?? hit.title ?? String(index)}>
                {index > 0 ? <NativeDivider inset={16} /> : null}
                <NativeListRow
                  label={hit.title ?? t('explore.article_fallback', 'Article')}
                  description={
                    hit.publisherName || hit.subdomain
                      ? (hit.publisherName ?? hit.subdomain)
                      : undefined
                  }
                  onPress={() => openArticle(hit)}
                  showChevron={false}
                  right={chevron}
                />
              </View>
            ))}
          </ScrollView>
        )
      ) : tab === 'thoughts' ? (
        thoughtHits.length === 0 ? (
          <NativeEmptyState
            icon={searchOffIcon}
            message={t('explore.no_thoughts', 'Aucune pensée trouvée pour cette recherche.')}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
            {thoughtHits.map((hit, index) => (
              <View key={hit.id}>
                {index > 0 ? <NativeDivider inset={16} /> : null}
                <NativeListRow
                  label={hit.content}
                  description={
                    hit.authorUsername ? `@${hit.authorUsername}` : (hit.authorName ?? undefined)
                  }
                  onPress={() => router.push({ pathname: '/thought/[id]', params: { id: hit.id } })}
                  showChevron={false}
                  right={chevron}
                />
              </View>
            ))}
            {thoughtsQuery.hasNextPage ? (
              <NativeButton
                label={
                  thoughtsQuery.isFetchingNextPage
                    ? t('explore.loading_more', 'Chargement…')
                    : t('explore.load_more', 'Charger plus')
                }
                onPress={() => void thoughtsQuery.fetchNextPage()}
                loading={thoughtsQuery.isFetchingNextPage}
                variant="ghost"
                size="sm"
                fullWidth
                accessibilityLabel={t('explore.load_more', 'Charger plus')}
                style={styles.loadMore}
              />
            ) : null}
          </ScrollView>
        )
      ) : (usersQuery.data ?? []).length === 0 ? (
        <NativeEmptyState
          icon={searchOffIcon}
          message={t('explore.no_users', 'Aucun compte trouvé pour cette recherche.')}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
          {(usersQuery.data ?? []).map((hit, index) => (
            <View key={hit.id}>
              {index > 0 ? <NativeDivider inset={16} /> : null}
              <NativeListRow
                label={hit.name || (hit.username ? `@${hit.username}` : hit.id)}
                description={
                  hit.username
                    ? `@${hit.username}${hit.heroText ? ` · ${hit.heroText}` : ''}`
                    : (hit.heroText ?? undefined)
                }
                onPress={() => {
                  const username = hit.username || hit.slug || hit.subdomain;
                  if (!username) return;
                  router.push({ pathname: '/user/[username]', params: { username } });
                }}
                showChevron={false}
                right={chevron}
              />
            </View>
          ))}
        </ScrollView>
      )}
    </NativeScreen>
  );
}

const styles = StyleSheet.create({
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  tabsWrap: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  results: {
    paddingBottom: 24,
  },
  shelf: {
    marginBottom: 20,
  },
  shelfTitle: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  trendingNote: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  loadMore: {
    marginTop: 12,
    marginHorizontal: 16,
  },
});
