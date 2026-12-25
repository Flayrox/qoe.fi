// =====================================================================
// ⋯ PostMenu — Menu d'actions d'une pensée (100 % Lucide, NativeSheet)
// =====================================================================
// Regroupe : stats réelles (auteur, 0 faux viewCount), épingler, supprimer,
// copier texte/lien, traduire, masquer, muet, bloquer, signaler, feedback.
// =====================================================================

import { formatCompactCount } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import { feedKeys } from '@qoe/sdk/mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import {
  Ban,
  BarChart2,
  Copy,
  Ellipsis,
  EyeOff,
  Frown,
  Heart,
  Languages,
  Link2,
  MessageCircle,
  Pin,
  Quote,
  Repeat2,
  Smile,
  Trash2,
  TriangleAlert,
  VolumeX,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  NativeSheet,
  NativeText,
  useNativeTheme,
  type NativeSheetGroup,
} from '@/components/ui';
import { ReportSheet } from '@/components/ui/report-sheet';
import { Toast } from '@/components/ui/toast';
import { useMe } from '@/hooks/use-me';
import { apiClient } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { NormalizedThought } from './normalize';

/**
 * Feuille de statistiques réelles d'une pensée (uniquement les compteurs
 * exposés par l'API Go : J'aime, Repartages, Citations, Réponses — zéro
 * faux `viewCount`).
 */
export function ThoughtStatsSheet({
  post,
  visible,
  onClose,
}: {
  post: NormalizedThought;
  visible: boolean;
  onClose: () => void;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const locale = getI18n().locale || 'fr';

  const quotesQuery = useQuery({
    queryKey: ['post', 'quotes-count', post.id],
    queryFn: async () => {
      const res = await apiClient.getPostQuotes(post.id, { limit: 100 });
      if (!res.ok) return null;
      return {
        count: res.data.items.length,
        hasMore: Boolean(res.data.hasMore),
      };
    },
    enabled: visible,
    staleTime: 30_000,
  });

  const formatMetric = (count: number) => formatCompactCount(count, { locale });
  const quotesLabel = quotesQuery.data
    ? `${formatMetric(quotesQuery.data.count)}${quotesQuery.data.hasMore ? '+' : ''}`
    : '—';

  const navigateEngagement = (kind: 'likes' | 'reposts' | 'quotes') => {
    onClose();
    playHaptic('Light');
    router.push({ pathname: '/post/[id]/[kind]', params: { id: post.id, kind } });
  };

  const groups: NativeSheetGroup[] = [
    {
      title: t('post.stats_real', 'Engagement réel'),
      items: [
        {
          key: 'likes',
          label: t('engagement.likes', 'J’aime'),
          icon: <Heart size={18} color={palette.engagementLike} strokeWidth={1.9} />,
          right: (
            <NativeText variant="callout" tone="secondary" tabularNums>
              {formatMetric(post.likeCount)}
            </NativeText>
          ),
          onPress: () => navigateEngagement('likes'),
        },
        {
          key: 'reposts',
          label: t('engagement.reposts', 'Repartages'),
          icon: <Repeat2 size={18} color={palette.engagementRepost} strokeWidth={1.9} />,
          right: (
            <NativeText variant="callout" tone="secondary" tabularNums>
              {formatMetric(post.repostCount)}
            </NativeText>
          ),
          onPress: () => navigateEngagement('reposts'),
        },
        {
          key: 'quotes',
          label: t('engagement.quotes', 'Citations'),
          icon: <Quote size={18} color={palette.primary} strokeWidth={1.9} />,
          right: (
            <NativeText variant="callout" tone="secondary" tabularNums>
              {quotesLabel}
            </NativeText>
          ),
          onPress: () => navigateEngagement('quotes'),
        },
        {
          key: 'replies',
          label: t('engagement.replies', 'Réponses'),
          icon: <MessageCircle size={18} color={palette.textSecondary} strokeWidth={1.9} />,
          right: (
            <NativeText variant="callout" tone="secondary" tabularNums>
              {formatMetric(post.replyCount)}
            </NativeText>
          ),
          onPress: onClose,
        },
      ],
    },
  ];

  return (
    <NativeSheet
      visible={visible}
      title={t('post.stats_title', 'Statistiques de la pensée')}
      groups={groups}
      bottomInset={insets.bottom}
      cancelLabel={t('common.close', 'Fermer')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
      onClose={onClose}
    />
  );
}

export function PostMenuButton({
  post,
  customButton,
}: {
  post: NormalizedThought;
  customButton?: (props: { onPress: () => void }) => React.ReactNode;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [busy, setBusy] = useState(false);
  const isOwn = me?.id === post.author.id;
  const authorHandle = (post.author.username || post.author.id || 'author').replace(/^@/, '');
  const postUrl = `https://qoe.fi/${authorHandle}/thought/${post.id}`;

  const onCopyText = async () => {
    setOpen(false);
    playHaptic('Light');
    await copyText(post.content);
    Toast.show(t('post.copied_text', 'Texte copié'), 'success');
  };

  const onCopyLink = async () => {
    setOpen(false);
    playHaptic('Light');
    await copyText(postUrl);
    Toast.show(t('post.copied_link', 'Lien copié'), 'success');
  };

  const onTranslate = () => {
    setOpen(false);
    void WebBrowser.openBrowserAsync(
      `https://translate.google.com/?sl=auto&tl=fr&text=${encodeURIComponent(post.content.slice(0, 900))}`
    );
  };

  const onDelete = async () => {
    setOpen(false);
    if (busy) return;
    setBusy(true);
    const res = await apiClient.deleteThought(post.id);
    setBusy(false);
    if (res.ok) {
      playHaptic('Success');
      Toast.show(t('post.deleted', 'Pensée supprimée'), 'success');
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
      if (router.canGoBack()) router.back();
    } else {
      playHaptic('Error');
      Toast.show(res.error, 'error');
    }
  };

  const onTogglePin = async () => {
    setOpen(false);
    const res = await apiClient.togglePin(post.id);
    if (res.ok) {
      playHaptic('Success');
      Toast.show(
        res.data.pinned ? t('post.pinned', 'Épinglé au profil') : t('post.unpinned', 'Désépinglé'),
        'success'
      );
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
    } else {
      playHaptic('Error');
      Toast.show(res.error, 'error');
    }
  };

  const onShowMore = async () => {
    setOpen(false);
    if (busy) return;
    setBusy(true);
    const res = await apiClient.showMore({ thoughtId: post.id });
    setBusy(false);
    if (res.ok) {
      playHaptic('Success');
      Toast.show(t('post.show_more_done', 'Tu verras plus de contenu comme ça.'), 'success');
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
    } else {
      playHaptic('Error');
      Toast.show(res.error, 'error');
    }
  };

  const onStub = (label: string) => {
    setOpen(false);
    Toast.show(t('post.coming_soon', `${label} — bientôt disponible`));
  };

  const onShowLess = async () => {
    setOpen(false);
    if (busy) return;
    setBusy(true);
    const res = await apiClient.showLess({ thoughtId: post.id });
    setBusy(false);
    if (res.ok) {
      playHaptic('Success');
      Toast.show(t('post.show_less_done', 'Tu verras moins de contenu comme ça.'), 'success');
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
    } else {
      playHaptic('Error');
      Toast.show(res.error, 'error');
    }
  };

  const onMute = async () => {
    setOpen(false);
    if (busy) return;
    setBusy(true);
    const res = await apiClient.toggleMuteUser(post.author.id);
    setBusy(false);
    if (res.ok) {
      playHaptic('Success');
      Toast.show(
        res.data.muted
          ? t('post.muted', `@${post.author.username || '…'} masqué`)
          : t('post.unmuted', `@${post.author.username || '…'} démasqué`),
        'success'
      );
    } else {
      playHaptic('Error');
      Toast.show(res.error, 'error');
    }
  };

  const onBlock = async () => {
    setOpen(false);
    if (busy) return;
    setBusy(true);
    const res = await apiClient.toggleBlockUser(post.author.id);
    setBusy(false);
    if (res.ok) {
      playHaptic('Success');
      Toast.show(
        res.data.blocked
          ? t('post.blocked', `@${post.author.username || '…'} bloqué`)
          : t('post.unblocked', `@${post.author.username || '…'} débloqué`),
        'success'
      );
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
    } else {
      playHaptic('Error');
      Toast.show(res.error, 'error');
    }
  };

  const onReport = () => {
    setOpen(false);
    setReportOpen(true);
  };

  const groups: NativeSheetGroup[] = [];

  if (isOwn) {
    groups.push({
      items: [
        {
          key: 'stats',
          label: t('post.stats', 'Voir les statistiques'),
          icon: <BarChart2 size={18} color={palette.text} strokeWidth={1.9} />,
          onPress: () => {
            setOpen(false);
            setStatsOpen(true);
          },
        },
        {
          key: 'pin',
          label: post.isPinned
            ? t('post.unpin', 'Désépingler du profil')
            : t('post.pin', 'Épingler au profil'),
          icon: <Pin size={18} color={palette.text} strokeWidth={1.9} />,
          onPress: () => void onTogglePin(),
          disabled: busy,
        },
        {
          key: 'delete',
          label: t('post.delete', 'Supprimer la pensée'),
          icon: <Trash2 size={18} color={palette.destructive} strokeWidth={1.9} />,
          destructive: true,
          onPress: () => void onDelete(),
          disabled: busy,
        },
      ],
    });
  }

  groups.push({
    items: [
      {
        key: 'translate',
        label: t('post.translate', 'Traduire'),
        icon: <Languages size={18} color={palette.text} strokeWidth={1.9} />,
        onPress: onTranslate,
      },
      {
        key: 'copy_text',
        label: t('post.copy_text', 'Copier le texte de la pensée'),
        icon: <Copy size={18} color={palette.text} strokeWidth={1.9} />,
        onPress: () => void onCopyText(),
      },
      {
        key: 'copy_link',
        label: t('post.copy_link', 'Copier le lien vers la pensée'),
        icon: <Link2 size={18} color={palette.text} strokeWidth={1.9} />,
        onPress: () => void onCopyLink(),
      },
    ],
  });

  if (!isOwn) {
    groups.push({
      items: [
        {
          key: 'hide',
          label: t('post.hide', 'Masquer cette pensée pour moi'),
          icon: <EyeOff size={18} color={palette.text} strokeWidth={1.9} />,
          onPress: () => onStub(t('post.hide', 'Masquer cette pensée pour moi')),
        },
        {
          key: 'muteThread',
          label: t('post.mute_thread', 'Mettre le fil en sourdine'),
          icon: <VolumeX size={18} color={palette.text} strokeWidth={1.9} />,
          onPress: () => onStub(t('post.mute_thread', 'Mettre le fil en sourdine')),
        },
        {
          key: 'mute',
          label: t('post.mute_account', `Masquer @${post.author.username || '…'}`),
          icon: <VolumeX size={18} color={palette.text} strokeWidth={1.9} />,
          onPress: () => void onMute(),
          disabled: busy,
        },
        {
          key: 'block',
          label: t('post.block', `Bloquer @${post.author.username || '…'}`),
          icon: <Ban size={18} color={palette.destructive} strokeWidth={1.9} />,
          destructive: true,
          onPress: () => void onBlock(),
          disabled: busy,
        },
        {
          key: 'report',
          label: t('post.report', 'Signaler la pensée'),
          icon: <TriangleAlert size={18} color={palette.destructive} strokeWidth={1.9} />,
          destructive: true,
          onPress: onReport,
          disabled: busy,
        },
      ],
    });
  }

  groups.push({
    items: [
      {
        key: 'more',
        label: t('post.show_more', 'Voir plus de contenu comme ça'),
        icon: <Smile size={18} color={palette.text} strokeWidth={1.9} />,
        onPress: () => void onShowMore(),
        disabled: busy,
      },
      {
        key: 'less',
        label: t('post.show_less', 'Voir moins de contenu comme ça'),
        icon: <Frown size={18} color={palette.text} strokeWidth={1.9} />,
        onPress: () => void onShowLess(),
        disabled: busy,
      },
    ],
  });

  return (
    <>
      {customButton ? (
        customButton({ onPress: () => setOpen(true) })
      ) : (
        <Pressable
          onPress={() => {
            playHaptic('Light');
            setOpen(true);
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.btn, pressed ? styles.pressed : null]}
          accessibilityRole="button"
          accessibilityLabel={t('post.more', 'Plus d’options')}
        >
          <Ellipsis size={18} color={palette.textSecondary} strokeWidth={1.9} />
        </Pressable>
      )}
      <NativeSheet
        visible={open}
        groups={groups}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        onClose={() => setOpen(false)}
      />
      <ThoughtStatsSheet post={post} visible={statsOpen} onClose={() => setStatsOpen(false)} />
      <ReportSheet
        visible={reportOpen}
        targetId={post.id}
        targetType="thought"
        onClose={() => setReportOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    padding: 4,
    marginRight: -4,
  },
  pressed: {
    opacity: 0.5,
  },
});
