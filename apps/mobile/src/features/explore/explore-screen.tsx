// =====================================================================
// 🧭 ExploreScreen — Découverte + recherche (articles, pensées, comptes)
// =====================================================================
// Sans requête : étagères /v1/discover (articles + créateurs).
// Avec requête : onglets Articles (/search/articles), Pensées
// (/search/thoughts) et Comptes (/v1/users/search). Debounce 300 ms.
// Tous les éléments viennent de la couche partagée (@qoe/ui/native).
// =====================================================================

import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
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

  const articlesQuery = useQuery({
    queryKey: ['search', 'articles', debounced],
    queryFn: async () => {
      const res = await apiClient.searchArticles(debounced);
      if (!res.ok) throw new Error(res.error);
      return res.data.hits as ArticleHit[];
    },
    enabled: hasQuery && tab === 'articles',
  });

  const thoughtsQuery = useQuery({
    queryKey: ['search', 'thoughts', debounced],
    queryFn: async () => {
      const res = await apiClient.searchThoughts(debounced, { limit: 30 });
      if (!res.ok) throw new Error(res.error);
      return res.data.thoughts ?? [];
    },
    enabled: hasQuery && tab === 'thoughts',
  });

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

  const activeQuery =
    tab === 'articles' ? articlesQuery : tab === 'thoughts' ? thoughtsQuery : usersQuery;
  const isSearching = hasQuery && activeQuery.isFetching;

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
        discover.isPending ? (
          <NativeLoadingState label={t('common.loading', 'Chargement...')} />
        ) : discover.isError ? (
          <NativeErrorState
            message={t('explore.discover_error', 'Découverte indisponible')}
            onRetry={() => void discover.refetch()}
            retryLabel={t('common.retry', 'Réessayer')}
          />
        ) : (discover.data ?? []).length === 0 ? (
          <NativeEmptyState
            icon={
              <SymbolView
                name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
                size={32}
                tintColor={palette.textSecondary}
                weight="regular"
              />
            }
            message={t('explore.hint', 'Recherchez des articles, pensées et comptes sur Qoe.')}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
            {(discover.data ?? []).map((shelf) => (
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
            ))}
          </ScrollView>
        )
      ) : activeQuery.isPending ? (
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      ) : activeQuery.isError ? (
        <NativeErrorState
          message={t('explore.error', 'Recherche indisponible')}
          onRetry={() => void activeQuery.refetch()}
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
        (thoughtsQuery.data ?? []).length === 0 ? (
          <NativeEmptyState
            icon={searchOffIcon}
            message={t('explore.no_thoughts', 'Aucune pensée trouvée pour cette recherche.')}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
            {(thoughtsQuery.data ?? []).map((hit, index) => (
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
});
