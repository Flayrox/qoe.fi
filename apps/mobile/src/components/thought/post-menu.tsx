// =====================================================================
// ⋯ PostMenu — Menu d'actions d'une pensée (UIMenu Liquid Glass / M3)
// =====================================================================
// Utilise `NativeDropdownMenu` (popover verre liquide natif iOS 26 sous
// le doigt, M3 Dropdown sur Android, fallback NativeSheet) + feuilles
// modales dédiées pour les stats réelles et le signalement motivé.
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
import { useState, type ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  NativeDropdownMenu,
  NativeSheet,
  NativeText,
  useNativeTheme,
  type NativeMenuAction,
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
  trigger,
  customButton,
}: {
  post: NormalizedThought;
  /** Déclencheur visuel encapsulé directement dans `NativeDropdownMenu` (UIMenu). */
  trigger?: ReactNode;
  /** @deprecated Conservé pour compatibilité ; préférer `trigger`. */
  customButton?: (props: { onPress: () => void }) => ReactNode;
}) {
  const { palette } = useNativeTheme();
  const [statsOpen, setStatsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [busy, setBusy] = useState(false);
  const isOwn = me?.id === post.author.id;
  const authorHandle = (post.author.username || post.author.id || 'author').replace(/^@/, '');
  const postUrl = `https://qoe.fi/${authorHandle}/thought/${post.id}`;

  const onCopyText = async () => {
    playHaptic('Light');
    await copyText(post.content);
    Toast.show(t('post.copied_text', 'Texte copié'), 'success');
  };

  const onCopyLink = async () => {
    playHaptic('Light');
    await copyText(postUrl);
    Toast.show(t('post.copied_link', 'Lien copié'), 'success');
  };

  const onTranslate = () => {
    void WebBrowser.openBrowserAsync(
      `https://translate.google.com/?sl=auto&tl=fr&text=${encodeURIComponent(post.content.slice(0, 900))}`
    );
  };

  const onDelete = async () => {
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
    Toast.show(t('post.coming_soon', `${label} — bientôt disponible`));
  };

  const onShowLess = async () => {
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

  const handleSelect = (actionId: string) => {
    switch (actionId) {
      case 'stats':
        setStatsOpen(true);
        break;
      case 'pin':
        void onTogglePin();
        break;
      case 'delete':
        void onDelete();
        break;
      case 'translate':
        onTranslate();
        break;
      case 'copy_text':
        void onCopyText();
        break;
      case 'copy_link':
        void onCopyLink();
        break;
      case 'hide':
        onStub(t('post.hide', 'Masquer cette pensée pour moi'));
        break;
      case 'muteThread':
        onStub(t('post.mute_thread', 'Mettre le fil en sourdine'));
        break;
      case 'mute':
        void onMute();
        break;
      case 'block':
        void onBlock();
        break;
      case 'report':
        setReportOpen(true);
        break;
      case 'more':
        void onShowMore();
        break;
      case 'less':
        void onShowLess();
        break;
    }
  };

  const menuActions: NativeMenuAction[] = [];

  if (isOwn) {
    menuActions.push({
      id: 'group_own',
      title: '',
      displayInline: true,
      subactions: [
        {
          id: 'stats',
          title: t('post.stats', 'Voir les statistiques'),
          icon: BarChart2,
          sfSymbol: 'chart.bar',
        },
        {
          id: 'pin',
          title: post.isPinned
            ? t('post.unpin', 'Désépingler du profil')
            : t('post.pin', 'Épingler au profil'),
          icon: Pin,
          sfSymbol: post.isPinned ? 'pin.slash' : 'pin',
          disabled: busy,
        },
        {
          id: 'delete',
          title: t('post.delete', 'Supprimer la pensée'),
          icon: Trash2,
          sfSymbol: 'trash',
          destructive: true,
          disabled: busy,
        },
      ],
    });
  }

  menuActions.push({
    id: 'group_share',
    title: '',
    displayInline: true,
    subactions: [
      {
        id: 'translate',
        title: t('post.translate', 'Traduire'),
        icon: Languages,
        sfSymbol: 'globe',
      },
      {
        id: 'copy_text',
        title: t('post.copy_text', 'Copier le texte de la pensée'),
        icon: Copy,
        sfSymbol: 'doc.on.doc',
      },
      {
        id: 'copy_link',
        title: t('post.copy_link', 'Copier le lien vers la pensée'),
        icon: Link2,
        sfSymbol: 'link',
      },
    ],
  });

  if (!isOwn) {
    menuActions.push({
      id: 'group_moderation',
      title: '',
      displayInline: true,
      subactions: [
        {
          id: 'hide',
          title: t('post.hide', 'Masquer cette pensée pour moi'),
          icon: EyeOff,
          sfSymbol: 'eye.slash',
        },
        {
          id: 'muteThread',
          title: t('post.mute_thread', 'Mettre le fil en sourdine'),
          icon: VolumeX,
          sfSymbol: 'bell.slash',
        },
        {
          id: 'mute',
          title: t('post.mute_account', `Masquer @${post.author.username || '…'}`),
          icon: VolumeX,
          sfSymbol: 'speaker.slash',
          disabled: busy,
        },
        {
          id: 'block',
          title: t('post.block', `Bloquer @${post.author.username || '…'}`),
          icon: Ban,
          sfSymbol: 'person.crop.circle.badge.xmark',
          destructive: true,
          disabled: busy,
        },
        {
          id: 'report',
          title: t('post.report', 'Signaler la pensée'),
          icon: TriangleAlert,
          sfSymbol: 'exclamationmark.triangle',
          destructive: true,
          disabled: busy,
        },
      ],
    });
  }

  menuActions.push({
    id: 'group_feedback',
    title: '',
    displayInline: true,
    subactions: [
      {
        id: 'more',
        title: t('post.show_more', 'Voir plus de contenu comme ça'),
        icon: Smile,
        sfSymbol: 'hand.thumbsup',
        disabled: busy,
      },
      {
        id: 'less',
        title: t('post.show_less', 'Voir moins de contenu comme ça'),
        icon: Frown,
        sfSymbol: 'hand.thumbsdown',
        disabled: busy,
      },
    ],
  });

  const triggerNode =
    trigger ??
    (customButton ? (
      customButton({ onPress: () => {} })
    ) : (
      <View
        style={styles.btn}
        accessible
        accessibilityRole="button"
        accessibilityLabel={t('post.more', 'Plus d’options')}
      >
        <Ellipsis size={18} color={palette.textSecondary} strokeWidth={1.9} />
      </View>
    ));

  return (
    <>
      <NativeDropdownMenu actions={menuActions} onSelect={handleSelect}>
        {triggerNode}
      </NativeDropdownMenu>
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
