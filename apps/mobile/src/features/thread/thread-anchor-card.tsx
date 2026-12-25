// =====================================================================
// 🎯 ThreadAnchorCard — Post focus d'un fil (v2, 0 hex, 0 double badge)
// =====================================================================

import { formatPostDetailDateLocalized } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { getPostShadow, updatePostShadow } from '@qoe/sdk/mobile';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { BarChart2, Globe } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { resolveDisplay, type NormalizedThought } from '@/components/thought/normalize';
import { PostContent } from '@/components/thought/post-content';
import { ThoughtStatsSheet } from '@/components/thought/post-menu';
import { ThoughtActions } from '@/components/thought/thought-actions';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeText,
  NativeUserHandle,
  useNativeTheme,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { ThreadFollowButton } from '@/features/thread/thread-follow-button';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { LINEAR_AVI_WIDTH, OUTER_SPACE, REPLY_LINE_WIDTH } from './thread-post';

export function ThreadAnchorCard({
  post,
  showParentLine = false,
  onReply,
}: {
  post: NormalizedThought;
  showParentLine?: boolean;
  onReply?: (postId: string) => void;
}) {
  const { palette } = useNativeTheme();
  const locale = getI18n().locale || 'fr';
  const { display, quoted } = resolveDisplay(post);
  const { data: me } = useMe();
  const { session } = useAuth();
  const user = session?.user;
  const [statsOpen, setStatsOpen] = useState(false);

  const openProfile = () => {
    const username = display.author.username || display.author.id;
    router.push({ pathname: '/user/[username]', params: { username } });
  };

  const isOwn =
    (me?.id && display.author.id && me.id === display.author.id) ||
    (user?.id && display.author.id && user.id === display.author.id) ||
    (me?.username &&
      display.author.username &&
      me.username.toLowerCase() === display.author.username.toLowerCase()) ||
    (user?.user_metadata?.username &&
      display.author.username &&
      (user.user_metadata.username as string).toLowerCase() ===
        display.author.username.toLowerCase());

  const onTranslate = () => {
    playHaptic('Light');
    void WebBrowser.openBrowserAsync(
      `https://translate.google.com/?sl=auto&tl=fr&text=${encodeURIComponent(display.content.slice(0, 900))}`
    );
  };

  const handleDoubleTapLike = () => {
    const current = getPostShadow(display.id);
    if (current?.liked ?? display.liked) return;
    updatePostShadow(display.id, { liked: true });
    void apiClient.toggleLike(display.id).then((res) => {
      if (res.ok) {
        updatePostShadow(display.id, { liked: Boolean(res.data?.liked) });
      } else {
        updatePostShadow(display.id, { liked: false });
      }
    });
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.background,
          borderBottomColor: palette.border,
        },
      ]}
    >
      {/* Connecteur montant uniquement si vrai parent au-dessus */}
      {showParentLine ? (
        <View style={styles.parentLineRow}>
          <View style={styles.parentLineCol}>
            <View style={[styles.parentLine, { backgroundColor: palette.borderStrong }]} />
          </View>
        </View>
      ) : null}

      {/* En-tête auteur unifié (zéro double badge certifié) */}
      <View style={styles.headerRow}>
        <Pressable onPress={openProfile} style={styles.authorTouchArea} accessibilityRole="button">
          <NativeAvatar
            user={display.author}
            size="md"
            recyclingKey={display.author.logoUrl ?? display.author.id}
          />
          <NativeUserHandle
            user={display.author}
            size="md"
            handle="below"
            style={styles.authorHandle}
          />
        </Pressable>

        {isOwn ? (
          <Pressable
            onPress={() => {
              playHaptic('Light');
              setStatsOpen(true);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('post.stats', 'Voir les statistiques')}
            style={({ pressed }) => [
              styles.statsPill,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
              pressed ? { opacity: 0.7 } : null,
            ]}
          >
            <BarChart2 size={14} color={palette.textSecondary} strokeWidth={2} />
            <NativeText variant="caption" tone="secondary">
              {t('post.stats_short', 'Stats')}
            </NativeText>
          </Pressable>
        ) : display.author.username ? (
          <View style={styles.headerRight}>
            <ThreadFollowButton authorId={display.author.id} username={display.author.username} />
          </View>
        ) : null}
      </View>

      {/* Traduction */}
      <Pressable onPress={onTranslate} style={styles.translateRow} hitSlop={6}>
        <Globe size={13.5} color={palette.primary} strokeWidth={2} />
        <NativeText variant="caption" tone="brand" style={styles.translateText}>
          {t('post.show_translation', 'Traduire la pensée')}
        </NativeText>
      </Pressable>

      {/* Corps du post focus */}
      <View style={styles.bodyContent}>
        <PostContent
          post={display}
          quoted={quoted}
          big
          truncate={false}
          onDoubleTapLike={handleDoubleTapLike}
        />
      </View>

      {/* Date & heure localisées */}
      <View style={styles.dateRow}>
        <NativeText variant="footnote" tone="secondary">
          {formatPostDetailDateLocalized(display.createdAt, locale)}
        </NativeText>
      </View>

      {/* Séparateur hairline */}
      <View style={[styles.hairline, { backgroundColor: palette.border }]} />

      {/* Barre d'actions unifiée */}
      <View style={styles.controlsRow}>
        <ThoughtActions post={display} size="lg" onReply={onReply} />
      </View>

      <ThoughtStatsSheet
        post={display}
        visible={statsOpen}
        onClose={() => setStatsOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: OUTER_SPACE,
    paddingTop: 4,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  parentLineRow: {
    flexDirection: 'row',
    height: 12,
    marginBottom: 4,
  },
  parentLineCol: {
    width: LINEAR_AVI_WIDTH,
    alignItems: 'center',
  },
  parentLine: {
    width: REPLY_LINE_WIDTH,
    flex: 1,
    borderRadius: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  authorTouchArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  authorHandle: {
    flex: 1,
    minWidth: 0,
  },
  headerRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  statsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  translateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    marginBottom: 6,
    alignSelf: 'flex-start',
  },
  translateText: {
    fontWeight: '500',
  },
  bodyContent: {
    marginTop: 2,
    marginBottom: 10,
  },
  dateRow: {
    marginTop: 2,
    marginBottom: 12,
  },
  controlsRow: {
    paddingTop: 4,
    paddingBottom: 2,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
});
