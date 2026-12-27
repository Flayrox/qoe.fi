// =====================================================================
// 🖍️ HighlightActionsPopover — Menu Liquid Glass d'un surlignage (tap)
// =====================================================================
// Ouvert quand on tape sur un <mark> inline :
//   - si le surlignage porte une note, elle s'affiche au-dessus du menu ;
//   - actions : Annoter, bascule Privée/Publique, Citer, Supprimer ;
//   - jetons sémantiques v2 uniquement, 100 % Lucide.
// =====================================================================

import { useQueryClient } from '@tanstack/react-query';
import { MessageSquare, X } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { HighlightLike } from '@/components/article/html-blocks-core';
import { GlassComposer } from '@/components/composer/glass-composer';
import {
  NATIVE_RADII,
  NativeGlassSurface,
  NativeSpinner,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { HIGHLIGHT_INKS, type HighlightInk } from '@/features/article/highlight-colors';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { removePendingHighlight, updatePendingHighlightNote } from '@/lib/highlight-queue';
import { t } from '@/lib/i18n';
import { feedKeys, type Highlight } from '@qoe/sdk/mobile';

type Mode = 'menu' | 'annotate' | 'quote';

const POPOVER_HEIGHT = 40;
const CARET_HEIGHT = 6;
const LINE_HEIGHT = 28.5;

export function HighlightActionsPopover({
  highlight,
  articleId,
  point,
  onClose,
  allowPublicAnnotations = true,
  fontScale = 1,
  currentInk,
  onSelectInk,
}: {
  highlight: HighlightLike;
  articleId: string;
  point: { x: number; y: number };
  onClose: () => void;
  allowPublicAnnotations?: boolean;
  fontScale?: number;
  currentInk?: HighlightInk;
  onSelectInk?: (ink: HighlightInk) => void;
}) {
  const { palette } = useNativeTheme();
  const reduceMotion = useReduceMotion();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const myId = session?.user?.id;
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(() => Math.max(0, windowWidth - 32));
  const [mode, setMode] = useState<Mode>('menu');
  const [busy, setBusy] = useState(false);

  const mine = highlight.readerId != null && highlight.readerId === myId;
  const isPending = highlight.pending === true;
  const hasNote = Boolean(highlight.note?.trim());
  const isPublic = highlight.isPublic === true;
  const canToggleVisibility = mine && !isPending && Boolean(highlight.id);

  const scaledLineHeight = Math.round(LINE_HEIGHT * fontScale);
  const isAbove = point.y >= 46 + scaledLineHeight;
  const pillTop = isAbove
    ? Math.max(8, Math.round(point.y - scaledLineHeight / 2 - POPOVER_HEIGHT - CARET_HEIGHT - 6))
    : Math.max(8, Math.round(point.y + scaledLineHeight / 2 + 6));
  const top =
    mode === 'menu' && hasNote && isAbove
      ? Math.max(8, pillTop - 76)
      : mode === 'menu'
        ? pillTop
        : point.y >= 180
          ? Math.max(8, Math.round(point.y - 170))
          : Math.max(8, Math.round(point.y + 24));

  const invalidateLibrary = () => {
    void queryClient.invalidateQueries({ queryKey: ['library', 'highlights'] });
  };

  const handleSubmitNote = (note: string) => {
    if (busy) return;
    setBusy(true);
    const trimmed = note.trim();
    const done = () => {
      Toast.show(
        trimmed
          ? t('article.selection_note_done', 'Annotation ajoutée')
          : t('highlights.note_removed', 'Annotation retirée'),
        'success'
      );
      onClose();
    };
    if (isPending && highlight.localId) {
      void updatePendingHighlightNote(highlight.localId, trimmed || null).then(done);
      return;
    }
    const id = highlight.id;
    if (!id) {
      done();
      return;
    }
    const prev = queryClient.getQueryData<Highlight[]>(['highlights', articleId]);
    queryClient.setQueryData<Highlight[]>(['highlights', articleId], (old) =>
      (old ?? []).map((h) => (h.id === id ? { ...h, note: trimmed || null } : h))
    );
    done();
    void (async () => {
      const res = await apiClient.updateHighlight(id, { note: trimmed || null });
      if (!res.ok) {
        if (prev) queryClient.setQueryData(['highlights', articleId], prev);
        Toast.show(t('highlights.error', 'Impossible de mettre à jour'), 'error');
        return;
      }
      invalidateLibrary();
    })();
  };

  const toggleVisibility = () => {
    if (busy || !highlight.id) return;
    const id = highlight.id;
    const nextPublic = !isPublic;
    if (nextPublic && !allowPublicAnnotations) {
      Toast.show(
        t(
          'annotations.public_disabled',
          'Les annotations publiques sont désactivées pour cet article.'
        ),
        'error'
      );
      return;
    }
    setBusy(true);
    void (async () => {
      const res = await apiClient.updateHighlight(id, { isPublic: nextPublic });
      if (!res.ok) {
        Toast.show(res.error || t('highlights.error', 'Impossible de mettre à jour'), 'error');
        setBusy(false);
        return;
      }
      const apply = (old: Highlight[] | undefined) =>
        (old ?? []).map((item) =>
          item.id === id ? { ...item, isPublic: res.data.isPublic } : item
        );
      queryClient.setQueryData<Highlight[]>(['highlights', articleId], apply);
      queryClient.setQueryData<Highlight[]>(['article-annotations', articleId], apply);
      void queryClient.invalidateQueries({ queryKey: ['article-annotations', articleId] });
      invalidateLibrary();
      Toast.show(
        nextPublic
          ? t('annotations.made_public', 'Annotation rendue publique')
          : t('annotations.made_private', 'Annotation rendue privée'),
        'success'
      );
      setBusy(false);
      onClose();
    })();
  };

  const handleSubmitQuote = (commentary: string) => {
    if (busy) return;
    setBusy(true);
    void (async () => {
      const res = await apiClient.createThought(commentary.trim(), {
        quotedArticleId: articleId,
        quotedExcerpt: highlight.text ?? '',
      });
      if (!res.ok) {
        Toast.show(t('article.selection_error', "Impossible d'envoyer"), 'error');
        return;
      }
      void queryClient.invalidateQueries({ queryKey: feedKeys.all });
      Toast.show(t('article.selection_quote_done', 'Extrait cité dans une pensée'), 'success');
      onClose();
    })();
  };

  const confirmDelete = () => {
    Alert.alert(
      t('highlights.delete_confirm_title', 'Supprimer ce surlignage ?'),
      t('highlights.delete_confirm_message', 'Cette action est définitive.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('common.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void remove(),
        },
      ]
    );
  };

  const remove = () => {
    if (busy) return;
    setBusy(true);
    const done = () => {
      Toast.show(t('highlights.delete_done', 'Surlignage supprimé'), 'success');
      onClose();
    };
    if (isPending && highlight.localId) {
      void removePendingHighlight(highlight.localId).then(done);
      return;
    }
    const id = highlight.id;
    if (!id) {
      done();
      return;
    }
    const prev = queryClient.getQueryData<Highlight[]>(['highlights', articleId]);
    queryClient.setQueryData<Highlight[]>(['highlights', articleId], (old) =>
      (old ?? []).filter((h) => h.id !== id)
    );
    done();
    void (async () => {
      const res = await apiClient.deleteHighlight(id);
      if (!res.ok) {
        if (prev) queryClient.setQueryData(['highlights', articleId], prev);
        Toast.show(t('highlights.error', 'Impossible de mettre à jour'), 'error');
        return;
      }
      invalidateLibrary();
    })();
  };

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.springify().damping(18).stiffness(260)}
      exiting={reduceMotion ? undefined : FadeOutDown.duration(120)}
      style={[styles.wrap, { top }]}
      pointerEvents="box-none"
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && Math.abs(w - containerWidth) > 1) setContainerWidth(w);
      }}
    >
      {mode === 'menu' ? (
        <View style={styles.column} collapsable={false}>
          {hasNote ? (
            <View
              style={[
                styles.noteCard,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                  shadowColor: palette.shadow,
                },
              ]}
            >
              <MessageSquare size={14} color={palette.primary} strokeWidth={1.9} />
              <NativeText variant="caption" numberOfLines={3} style={styles.noteText}>
                {highlight.note}
              </NativeText>
            </View>
          ) : null}
          {onSelectInk ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: palette.card,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: palette.borderStrong,
                alignSelf: 'center',
                marginBottom: 6,
              }}
            >
              {HIGHLIGHT_INKS.map((ink) => {
                const active = (currentInk ?? 'coral') === ink.key;
                return (
                  <Pressable
                    key={ink.key}
                    onPress={() => {
                      playHaptic('Selection');
                      onSelectInk(ink.key);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={ink.label}
                    hitSlop={6}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: ink.swatch,
                      borderWidth: active ? 2 : 0,
                      borderColor: palette.text,
                    }}
                  />
                );
              })}
            </View>
          ) : null}
          <HighlightCallout
            isAbove={isAbove}
            targetX={point.x}
            containerWidth={containerWidth}
            busy={busy}
            mine={mine}
            isPublic={isPublic}
            canToggleVisibility={canToggleVisibility}
            canMakePublic={allowPublicAnnotations}
            onToggleVisibility={toggleVisibility}
            onAnnotate={() => {
              playHaptic('Light');
              setMode('annotate');
            }}
            onQuote={() => {
              playHaptic('Light');
              setMode('quote');
            }}
            onDelete={confirmDelete}
          />
        </View>
      ) : (
        <View
          style={styles.composerWrap}
          collapsable={false}
          onStartShouldSetResponder={() => true}
        >
          <GlassComposer
            position="floating"
            initialExpanded
            floatingTop={0}
            placeholder={
              mode === 'quote'
                ? t('article.selection_quote_placeholder', 'Commentez l’extrait…')
                : t('article.selection_note_placeholder', 'Votre annotation…')
            }
            quotedChip={
              <QuoteChip
                text={highlight.text ?? ''}
                onCancel={() => {
                  playHaptic('Light');
                  setMode('menu');
                }}
              />
            }
            expandedHeight={160}
            slotExpandable={false}
            onSubmit={mode === 'quote' ? handleSubmitQuote : handleSubmitNote}
          />
        </View>
      )}
    </Animated.View>
  );
}

// ─── Callout Liquid Glass ──────────────────────────────────────────────

function HighlightCallout({
  isAbove,
  targetX,
  containerWidth,
  busy,
  mine,
  isPublic,
  canToggleVisibility,
  canMakePublic,
  onToggleVisibility,
  onAnnotate,
  onQuote,
  onDelete,
}: {
  isAbove: boolean;
  targetX?: number;
  containerWidth: number;
  busy: boolean;
  mine: boolean;
  isPublic: boolean;
  canToggleVisibility: boolean;
  canMakePublic: boolean;
  onToggleVisibility: () => void;
  onAnnotate: () => void;
  onQuote: () => void;
  onDelete: () => void;
}) {
  const { palette, scheme, highContrast } = useNativeTheme();
  const [pillWidth, setPillWidth] = useState(260);

  const caretColor = highContrast ? palette.surfaceElevated : palette.glass;
  const separatorColor = palette.borderStrong;
  const pressedBg = palette.surfaceSelected;

  const resolvedTargetX = targetX ?? containerWidth / 2;
  const idealLeft = resolvedTargetX - pillWidth / 2;
  const pillLeft = Math.max(8, Math.min(containerWidth - pillWidth - 8, idealLeft));
  const relativeX = resolvedTargetX - pillLeft;
  const caretOffset = Math.max(16, Math.min(pillWidth - 16, relativeX));
  const caretLeft = Math.round(caretOffset - 7);

  return (
    <View
      style={[styles.calloutContainer, { left: Math.round(pillLeft), width: pillWidth }]}
      pointerEvents="box-none"
    >
      {!isAbove ? (
        <View style={[styles.caretUp, { borderBottomColor: caretColor, marginLeft: caretLeft }]} />
      ) : null}
      <View
        collapsable={false}
        onStartShouldSetResponder={() => true}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && Math.abs(w - pillWidth) > 1) setPillWidth(w);
        }}
      >
        <NativeGlassSurface
          tier="chrome"
          borderRadius={NATIVE_RADII.md}
          colorScheme={scheme}
          interactive
          style={styles.calloutPill}
        >
          {busy ? (
            <NativeSpinner color={palette.text} size="small" style={styles.busySpinner} />
          ) : (
            <>
              {mine ? (
                <>
                  <CalloutActionItem
                    label={t('article.selection_note', 'Annoter')}
                    onPress={onAnnotate}
                    textColor={palette.text}
                    pressedBg={pressedBg}
                  />
                  <View style={[styles.separator, { backgroundColor: separatorColor }]} />
                </>
              ) : null}
              {canToggleVisibility ? (
                <>
                  <CalloutActionItem
                    label={
                      isPublic
                        ? t('annotations.make_private', 'Rendre privée')
                        : t('annotations.make_public', 'Rendre publique')
                    }
                    onPress={onToggleVisibility}
                    textColor={palette.text}
                    pressedBg={pressedBg}
                    disabled={!isPublic && !canMakePublic}
                  />
                  <View style={[styles.separator, { backgroundColor: separatorColor }]} />
                </>
              ) : null}
              <CalloutActionItem
                label={t('article.selection_quote', 'Citer')}
                onPress={onQuote}
                textColor={palette.text}
                pressedBg={pressedBg}
              />
              {mine ? (
                <>
                  <View style={[styles.separator, { backgroundColor: separatorColor }]} />
                  <CalloutActionItem
                    label={t('highlights.delete', 'Supprimer')}
                    onPress={onDelete}
                    textColor={palette.destructive}
                    pressedBg={pressedBg}
                  />
                </>
              ) : null}
            </>
          )}
        </NativeGlassSurface>
      </View>
      {isAbove ? (
        <View style={[styles.caretDown, { borderTopColor: caretColor, marginLeft: caretLeft }]} />
      ) : null}
    </View>
  );
}

function CalloutActionItem({
  label,
  onPress,
  textColor,
  pressedBg,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  textColor: string;
  pressedBg: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        playHaptic('Light');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.menuItem,
        pressed && !disabled && { backgroundColor: pressedBg },
        disabled && styles.disabledItem,
      ]}
    >
      <NativeText variant="footnoteStrong" color={textColor} numberOfLines={1}>
        {label}
      </NativeText>
    </Pressable>
  );
}

function QuoteChip({ text, onCancel }: { text: string; onCancel?: () => void }) {
  const { palette } = useNativeTheme();
  return (
    <View
      style={[
        styles.quoteChip,
        { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
      ]}
    >
      <View style={styles.quoteChipRow}>
        <NativeText
          variant="caption"
          tone="secondary"
          italic
          numberOfLines={2}
          style={styles.quoteChipText}
        >
          « {text} »
        </NativeText>
        {onCancel ? (
          <Pressable
            onPress={onCancel}
            hitSlop={8}
            style={styles.quoteCancelButton}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel', 'Annuler')}
          >
            <X size={14} color={palette.textSecondary} strokeWidth={1.9} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 95,
    elevation: 12,
  },
  column: {
    alignItems: 'flex-start',
    gap: 6,
  },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    maxWidth: 280,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  noteText: {
    flex: 1,
    lineHeight: 18,
  },
  composerWrap: {
    width: '100%',
    minHeight: 50,
  },
  calloutContainer: {
    position: 'relative',
    alignItems: 'flex-start',
  },
  calloutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: POPOVER_HEIGHT,
    overflow: 'hidden',
  },
  menuItem: {
    paddingHorizontal: 13,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledItem: {
    opacity: 0.4,
  },
  separator: {
    width: StyleSheet.hairlineWidth,
    height: 18,
  },
  caretDown: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: CARET_HEIGHT,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -StyleSheet.hairlineWidth,
  },
  caretUp: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: CARET_HEIGHT,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginBottom: -StyleSheet.hairlineWidth,
  },
  busySpinner: {
    paddingHorizontal: 24,
  },
  quoteChip: {
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  quoteChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  quoteChipText: {
    flex: 1,
  },
  quoteCancelButton: {
    padding: 2,
  },
});
