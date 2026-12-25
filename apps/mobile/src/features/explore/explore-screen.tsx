// =====================================================================
// 🧭 ExploreScreen — Recherche + découverte
// =====================================================================
// Champ de recherche (debounce) sur /search/articles (Meilisearch) +
// suggestions/états vide. Résultats → ouverture de l'article.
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
  useNativeTheme,
} from '@/components/ui';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

type Hit = {
  id?: string;
  title?: string;
  slug?: string;
  publisherId?: string;
  subdomain?: string;
  publisherName?: string;
};

export function ExploreScreen() {
  const { palette } = useNativeTheme();
  const params = useLocalSearchParams<{ q?: string }>();
  const initialQuery = typeof params.q === 'string' ? params.q : '';
  const [input, setInput] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);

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

  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ['search', 'articles', debounced],
    queryFn: async () => {
      const res = await apiClient.searchArticles(debounced);
      if (!res.ok) throw new Error(res.error);
      return res.data.hits as Hit[];
    },
    enabled: debounced.length > 0,
  });

  const hits = data ?? [];
  const searchIcon = (
    <SymbolView
      name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
      size={17}
      tintColor={palette.textSecondary}
      weight="regular"
    />
  );

  return (
    <NativeScreen edges={['top']}>
      <NativePageHeader title={t('explore.title', 'Explorer')} />

      <View style={styles.searchWrap}>
        <NativeSearchField
          value={input}
          onChangeText={setInput}
          placeholder={t('explore.placeholder', 'Rechercher des articles…')}
          accessibilityLabel={t('explore.search_label', 'Rechercher des articles')}
          clearAccessibilityLabel={t('common.clear', 'Effacer')}
          icon={searchIcon}
          loading={isFetching}
        />
      </View>

      {debounced.length === 0 ? (
        <NativeEmptyState
          icon={
            <SymbolView
              name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
              size={32}
              tintColor={palette.textSecondary}
              weight="regular"
            />
          }
          message={t('explore.hint', 'Recherchez des articles publiés sur Qoe.')}
        />
      ) : isPending ? (
        <NativeLoadingState label={t('common.loading', 'Chargement...')} />
      ) : isError ? (
        <NativeErrorState
          message={t('explore.error', 'Recherche indisponible')}
          onRetry={() => void refetch()}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      ) : hits.length === 0 ? (
        <NativeEmptyState
          icon={
            <SymbolView
              name={{ ios: 'doc.text.magnifyingglass', android: 'search_off', web: 'search_off' }}
              size={32}
              tintColor={palette.textSecondary}
              weight="regular"
            />
          }
          message={t('explore.no_results', 'Aucun article trouvé pour cette recherche.')}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
          {hits.map((hit, index) => (
            <View key={hit.id ?? hit.slug ?? hit.title ?? String(index)}>
              {index > 0 ? <NativeDivider inset={16} /> : null}
              <NativeListRow
                label={hit.title ?? t('explore.article_fallback', 'Article')}
                description={
                  hit.publisherName || hit.subdomain
                    ? (hit.publisherName ?? hit.subdomain)
                    : undefined
                }
                onPress={() => {
                  if (!hit.slug || !hit.publisherId) return;
                  router.push({
                    pathname: '/article/[slug]',
                    params: { slug: hit.slug, publisherId: hit.publisherId },
                  });
                }}
                showChevron={false}
                right={
                  <SymbolView
                    name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
                    size={14}
                    tintColor={palette.textTertiary}
                    weight="regular"
                  />
                }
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
  results: {
    paddingBottom: 24,
  },
});
