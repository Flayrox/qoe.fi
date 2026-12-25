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
  NativeAvatar,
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
  NativeUserHandle,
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
type ThoughtPeriod = 0 | 1 | 7 | 30;
type ArticleSort = 'relevance' | 'recent' | 'oldest';

const THOUGHT_PERIODS: { value: ThoughtPeriod; labelKey: string; label: string }[] = [
  { value: 0, labelKey: 'explore.period_all', label: 'Tout' },
  { value: 1, labelKey: 'explore.period_day', label: '24 h' },
  { value: 7, labelKey: 'explore.period_week', label: '7 jours' },
  { value: 30, labelKey: 'explore.period_month', label: '30 jours' },
];

const ARTICLE_SORTS: { value: ArticleSort; labelKey: string; label: string }[] = [
  { value: 'relevance', labelKey: 'explore.sort_relevance', label: 'Pertinence' },
  { value: 'recent', labelKey: 'explore.sort_recent', label: 'Récents' },
  { value: 'oldest', labelKey: 'explore.sort_oldest', label: 'Anciens' },
];

const ARTICLE_LANGUAGES: { code: string; labelKey: string; label: string }[] = [
  { code: 'fr', labelKey: 'explore.lang_fr', label: 'Français' },
  { code: 'en', labelKey: 'explore.lang_en', label: 'English' },
  { code: 'es', labelKey: 'explore.lang_es', label: 'Español' },
  { code: 'de', labelKey: 'explore.lang_de', label: 'Deutsch' },
  { code: 'it', labelKey: 'explore.lang_it', label: 'Italiano' },
  { code: 'pt', labelKey: 'explore.lang_pt', label: 'Português' },
];

export function ExploreScreen() {
  const { palette } = useNativeTheme();
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = typeof params.q === 'string' ? params.q : '';
  const [input, setInput] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [tab, setTab] = useState<SearchTab>('articles');
  const [thoughtSince, setThoughtSince] = useState<ThoughtPeriod>(0);
  const [tagOnly, setTagOnly] = useState(false);
  const [usersVerified, setUsersVerified] = useState(false);
  const [articleCategoryId, setArticleCategoryId] = useState('');
  const [articleLanguage, setArticleLanguage] = useState('');
  const [articleSort, setArticleSort] = useState<ArticleSort>('relevance');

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
  const queryTag = debounced.startsWith('#') ? debounced.slice(1).trim() : '';

  useEffect(() => {
    if (!queryTag) setTagOnly(false);
  }, [queryTag]);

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

  const searchCategoriesQuery = useQuery({
    queryKey: ['search', 'article-categories'],
    queryFn: async () => {
      const res = await apiClient.getArticleSearchCategories();
      if (!res.ok) throw new Error(res.error);
      return res.data.categories ?? [];
    },
    enabled: hasQuery && tab === 'articles',
    staleTime: 300_000,
  });
  const searchCategories = searchCategoriesQuery.data ?? [];

  const articlesQuery = useInfiniteQuery({
    queryKey: ['search', 'articles', debounced, articleCategoryId, articleLanguage, articleSort],
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
      const res = await apiClient.searchArticles(debounced, {
        limit: 20,
        ...(pageParam ? { cursor: pageParam } : {}),
        ...(articleCategoryId ? { categoryId: articleCategoryId } : {}),
        ...(articleLanguage ? { language: articleLanguage } : {}),
        ...(articleSort !== 'relevance' ? { sort: articleSort } : {}),
      });
      if (!res.ok) throw new Error(res.error);
      return {
        hits: (res.data.hits ?? []) as ArticleHit[],
        nextCursor: res.data.nextCursor ?? null,
        estimatedTotalHits: res.data.estimatedTotalHits ?? 0,
      };
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: hasQuery && tab === 'articles',
  });

  const articleHits = useMemo(
    () => articlesQuery.data?.pages.flatMap((page) => page.hits) ?? [],
    [articlesQuery.data]
  );
  const articleTotal = articlesQuery.data?.pages[0]?.estimatedTotalHits ?? 0;

  const thoughtsQuery = useInfiniteQuery({
    queryKey: ['search', 'thoughts', debounced, thoughtSince, tagOnly],
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
      const res = await apiClient.searchThoughts(debounced, {
        limit: 30,
        ...(pageParam ? { cursor: pageParam } : {}),
        ...(thoughtSince > 0 ? { sinceDays: thoughtSince } : {}),
        ...(tagOnly && queryTag ? { tag: queryTag } : {}),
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

  const usersQuery = useInfiniteQuery({
    queryKey: ['search', 'users', debounced, usersVerified],
    queryFn: async ({ pageParam }: { pageParam: number }) => {
      const res = await apiClient.searchUsers(debounced, {
        limit: 30,
        offset: pageParam,
        ...(usersVerified ? { verified: true } : {}),
      });
      if (!res.ok) throw new Error(res.error);
      return res.data ?? [];
    },
    initialPageParam: 0 as number,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === 30 ? allPages.length * 30 : undefined,
    enabled: hasQuery && tab === 'users',
  });

  const userHits = useMemo(
    () => usersQuery.data?.pages.flatMap((page) => page) ?? [],
    [usersQuery.data]
  );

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

      {hasQuery && tab === 'thoughts' ? (
        <View style={styles.filtersWrap}>
          <View style={styles.filterRow}>
            {THOUGHT_PERIODS.map((period) => {
              const active = thoughtSince === period.value;
              const label = t(period.labelKey, period.label);
              return (
                <NativeButton
                  key={period.value}
                  label={label}
                  onPress={() => setThoughtSince(period.value)}
                  variant={active ? 'primary' : 'secondary'}
                  size="sm"
                  accessibilityLabel={label}
                />
              );
            })}
            {queryTag ? (
              <NativeButton
                label={t('explore.filter_tag_only', 'Tag uniquement')}
                onPress={() => setTagOnly((value) => !value)}
                variant={tagOnly ? 'primary' : 'secondary'}
                size="sm"
                accessibilityLabel={t('explore.filter_tag_only', 'Tag uniquement')}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {hasQuery && tab === 'users' ? (
        <View style={styles.filtersWrap}>
          <View style={styles.filterRow}>
            <NativeButton
              label={t('explore.filter_verified', 'Certifiés uniquement')}
              onPress={() => setUsersVerified((value) => !value)}
              variant={usersVerified ? 'primary' : 'secondary'}
              size="sm"
              accessibilityLabel={t('explore.filter_verified', 'Certifiés uniquement')}
            />
          </View>
        </View>
      ) : null}

      {hasQuery && tab === 'articles' ? (
        <View style={styles.filtersWrap}>
          <View style={styles.filterRow}>
            {ARTICLE_SORTS.map((option) => {
              const label = t(option.labelKey, option.label);
              return (
                <NativeButton
                  key={option.value}
                  label={label}
                  onPress={() => setArticleSort(option.value)}
                  variant={articleSort === option.value ? 'primary' : 'secondary'}
                  size="sm"
                  accessibilityLabel={label}
                />
              );
            })}
            {articleCategoryId || articleLanguage || articleSort !== 'relevance' ? (
              <NativeButton
                label={t('explore.filters_reset', 'Réinitialiser')}
                onPress={() => {
                  setArticleCategoryId('');
                  setArticleLanguage('');
                  setArticleSort('relevance');
                }}
                variant="ghost"
                size="sm"
                accessibilityLabel={t('explore.filters_reset', 'Réinitialiser')}
              />
            ) : null}
          </View>
          <View style={styles.filterRow}>
            <NativeButton
              label={t('explore.lang_all', 'Toutes les langues')}
              onPress={() => setArticleLanguage('')}
              variant={articleLanguage === '' ? 'primary' : 'secondary'}
              size="sm"
              accessibilityLabel={t('explore.lang_all', 'Toutes les langues')}
            />
            {ARTICLE_LANGUAGES.map((language) => {
              const label = t(language.labelKey, language.label);
              return (
                <NativeButton
                  key={language.code}
                  label={label}
                  onPress={() => setArticleLanguage(language.code)}
                  variant={articleLanguage === language.code ? 'primary' : 'secondary'}
                  size="sm"
                  accessibilityLabel={label}
                />
              );
            })}
          </View>
          {searchCategories.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.categoryRow}
            >
              <NativeButton
                label={t('explore.category_all', 'Toutes les catégories')}
                onPress={() => setArticleCategoryId('')}
                variant={articleCategoryId === '' ? 'primary' : 'secondary'}
                size="sm"
                accessibilityLabel={t('explore.category_all', 'Toutes les catégories')}
              />
              {searchCategories.map((category) => (
                <NativeButton
                  key={category.id}
                  label={category.name}
                  onPress={() => setArticleCategoryId(category.id)}
                  variant={articleCategoryId === category.id ? 'primary' : 'secondary'}
                  size="sm"
                  accessibilityLabel={t('explore.category_filter_label', 'Filtrer par {category}', {
                    category: category.name,
                  })}
                />
              ))}
            </ScrollView>
          ) : null}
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
                        titleNode={
                          <NativeUserHandle
                            user={{
                              name: creator.name,
                              username: creator.username,
                              isCertified: (creator as { isCertified?: boolean }).isCertified,
                              type: 'PERSONAL',
                            }}
                            size="sm"
                            handle="below"
                            numberOfLines={1}
                          />
                        }
                        description={
                          creator.subscribersCount > 0
                            ? `${creator.subscribersCount} ${t('profile.subscribers', 'abonnés')}`
                            : undefined
                        }
                        leading={
                          <NativeAvatar
                            user={{
                              name: creator.name,
                              username: creator.username,
                              logoUrl: (creator as { logoUrl?: string | null }).logoUrl,
                            }}
                            size="sm"
                          />
                        }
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
        articleHits.length === 0 ? (
          <NativeEmptyState
            icon={searchOffIcon}
            message={t('explore.no_results', 'Aucun article trouvé pour cette recherche.')}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
            {articleTotal > 0 ? (
              <NativeText variant="caption" tone="secondary" style={styles.countNote}>
                {t('explore.results_count', '{count} résultats', { count: articleTotal })}
              </NativeText>
            ) : null}
            {articleHits.map((hit, index) => (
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
            {articlesQuery.hasNextPage ? (
              <NativeButton
                label={
                  articlesQuery.isFetchingNextPage
                    ? t('explore.loading_more', 'Chargement…')
                    : t('explore.load_more', 'Charger plus')
                }
                onPress={() => void articlesQuery.fetchNextPage()}
                loading={articlesQuery.isFetchingNextPage}
                variant="ghost"
                size="sm"
                fullWidth
                accessibilityLabel={t('explore.load_more', 'Charger plus')}
                style={styles.loadMore}
              />
            ) : null}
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
      ) : userHits.length === 0 ? (
        <NativeEmptyState
          icon={searchOffIcon}
          message={t('explore.no_users', 'Aucun compte trouvé pour cette recherche.')}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
          {userHits.map((hit, index) => (
            <View key={hit.id}>
              {index > 0 ? <NativeDivider inset={16} /> : null}
              <NativeListRow
                label={hit.name || (hit.username ? `@${hit.username}` : hit.id)}
                titleNode={
                  <NativeUserHandle
                    user={{
                      name: hit.name,
                      username: hit.username,
                      subdomain: hit.subdomain,
                      isCertified: (hit as { isCertified?: boolean }).isCertified,
                      type: (hit as { type?: string }).type,
                    }}
                    size="sm"
                    handle="below"
                    numberOfLines={1}
                  />
                }
                description={hit.heroText ?? undefined}
                leading={
                  <NativeAvatar
                    user={{
                      name: hit.name,
                      username: hit.username,
                      logoUrl: (hit as { logoUrl?: string | null }).logoUrl,
                      type: (hit as { type?: string }).type,
                    }}
                    size="sm"
                  />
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
          {usersQuery.hasNextPage ? (
            <NativeButton
              label={
                usersQuery.isFetchingNextPage
                  ? t('explore.loading_more', 'Chargement…')
                  : t('explore.load_more', 'Charger plus')
              }
              onPress={() => void usersQuery.fetchNextPage()}
              loading={usersQuery.isFetchingNextPage}
              variant="ghost"
              size="sm"
              fullWidth
              accessibilityLabel={t('explore.load_more', 'Charger plus')}
              style={styles.loadMore}
            />
          ) : null}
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
  filtersWrap: {
    paddingBottom: 8,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
  },
  countNote: {
    paddingHorizontal: 16,
    paddingBottom: 6,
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
