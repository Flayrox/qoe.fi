// =====================================================================
// ✉️ MessagesScreen — Messagerie directe plein écran
// =====================================================================
// - Header `CustomSubHeader` (`Messages`, bouton retour si poussé depuis
//   le fil, bouton `SquarePen` nouvelle conversation à droite).
// - `NativeSearchPill` filtrant en direct par nom, handle ou extrait.
// - Liste bord-à-bord 72px sur fond opaque OLED / clair.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { SquarePen } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { conversationKeys } from '@qoe/sdk/mobile';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NativeAvatar,
  NativeEmptyState,
  NativeListSeparator,
  NativeLoadingState,
  NativeSearchPill,
  NativeSheet,
  NativeUserHandle,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { ConversationList } from '@/features/messages/conversation-list';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

function NewConversationSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [creatingId, setCreatingId] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    const timer = setTimeout(() => setDebounced(trimmed), 220);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setDebounced('');
      setCreatingId(null);
    }
  }, [visible]);

  const { data: hits = [], isFetching } = useQuery({
    queryKey: ['messages', 'new-conversation-users', debounced],
    queryFn: async () => {
      const res = await apiClient.searchUsers(debounced, { limit: 15 });
      if (!res.ok) throw new Error(res.error);
      return me?.id ? res.data.filter((u) => u.id !== me.id) : res.data;
    },
    enabled: visible && debounced.length >= 2,
  });

  const startConversation = useCallback(
    async (userId: string) => {
      if (creatingId) return;
      playHaptic('Light');
      setCreatingId(userId);
      try {
        const res = await apiClient.createConversation(userId);
        if (!res.ok) {
          Toast.show(res.error, 'error');
          return;
        }
        void queryClient.invalidateQueries({ queryKey: conversationKeys.list() });
        onClose();
        router.push({ pathname: '/conversation/[id]', params: { id: res.data.id } });
      } catch {
        Toast.show(t('messages.create_error', 'Impossible de créer la conversation.'), 'error');
      } finally {
        setCreatingId(null);
      }
    },
    [creatingId, queryClient, onClose, router]
  );

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={t('messages.new_title', 'Nouveau message')}
      subtitle={t('messages.new_subtitle', 'Recherchez une personne pour démarrer une discussion.')}
      bottomInset={insets.bottom}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.sheetBody}>
        <NativeSearchPill
          value={query}
          onChangeText={setQuery}
          placeholder={t('messages.new_search_placeholder', 'Nom ou @handle…')}
          accessibilityLabel={t('messages.new_search_placeholder', 'Nom ou @handle…')}
          clearAccessibilityLabel={t('common.clear', 'Effacer')}
          loading={isFetching}
          autoFocus
        />

        <View style={styles.sheetResults}>
          {debounced.length < 2 ? (
            <NativeEmptyState
              compact
              message={t('messages.new_hint', 'Tapez au moins 2 caractères pour rechercher.')}
            />
          ) : isFetching && hits.length === 0 ? (
            <NativeLoadingState inline label={t('common.loading', 'Chargement...')} />
          ) : hits.length === 0 ? (
            <NativeEmptyState compact message={t('messages.new_empty', 'Aucun compte trouvé.')} />
          ) : (
            <ScrollView
              style={styles.sheetScroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {hits.map((hit, idx) => (
                <View key={hit.id}>
                  <Pressable
                    onPress={() => void startConversation(hit.id)}
                    disabled={creatingId !== null}
                    accessibilityRole="button"
                    accessibilityLabel={hit.name || hit.username || t('messages.title', 'Messages')}
                    style={({ pressed }) => [
                      styles.hitRow,
                      {
                        backgroundColor: pressed ? palette.surfaceElevated : 'transparent',
                        opacity: creatingId && creatingId !== hit.id ? 0.5 : 1,
                      },
                    ]}
                  >
                    <NativeAvatar
                      user={{
                        id: hit.id,
                        name: hit.name,
                        username: hit.username,
                        logoUrl: hit.logoUrl,
                      }}
                      size="md"
                    />
                    <NativeUserHandle
                      user={{
                        name: hit.name,
                        username: hit.username,
                        isCertified: hit.isCertified,
                      }}
                      size="sm"
                      handle="below"
                      style={styles.hitText}
                    />
                  </Pressable>
                  {idx < hits.length - 1 ? <NativeListSeparator inset={68} /> : null}
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </NativeSheet>
  );
}

export function MessagesScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [newSheetOpen, setNewSheetOpen] = useState(false);

  const canGoBack = router.canGoBack();
  const topPadding = insets.top + 56;

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('messages.title', 'Messages')}
        hideBackButton={!canGoBack}
        rightComponent={
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            onPress={() => setNewSheetOpen(true)}
            accessibilityLabel={t('messages.new_title', 'Nouveau message')}
            icon={<SquarePen size={19} color={palette.text} strokeWidth={2} />}
          />
        }
      />

      <View
        style={[
          styles.searchWrap,
          {
            paddingTop: topPadding + 4,
            backgroundColor: palette.background,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <NativeSearchPill
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t('messages.search_placeholder', 'Rechercher une conversation…')}
          accessibilityLabel={t('messages.search_placeholder', 'Rechercher une conversation…')}
          clearAccessibilityLabel={t('common.clear', 'Effacer')}
          cancelLabel={t('common.cancel', 'Annuler')}
          onCancel={() => setSearchQuery('')}
        />
      </View>

      <ConversationList
        searchQuery={searchQuery}
        style={styles.list}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 24 }}
      />

      <NewConversationSheet visible={newSheetOpen} onClose={() => setNewSheetOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  list: {
    flex: 1,
  },
  sheetBody: {
    gap: 12,
    paddingHorizontal: 4,
  },
  sheetResults: {
    minHeight: 160,
    maxHeight: 320,
  },
  sheetScroll: {
    flexGrow: 0,
  },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: 12,
  },
  hitText: {
    flex: 1,
    minWidth: 0,
  },
});
