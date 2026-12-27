// =====================================================================
// 🍏 SelectionPopover — Callout Liquid Glass pour sélection de texte
// =====================================================================
// - Pilule flottante `NativeGlassSurface tier="chrome"` (zéro double verre,
//   zéro hex en dur, s'adapte au thème clair/sombre OLED/contraste élevé) ;
// - Séparateurs verticaux fins entre les segments ;
// - Pointe directionnelle (caret) orientée vers la sélection ;
// - Basculement intelligent au-dessus / en-dessous ;
// - Actions : Surligner · Citer · Annoter · Copier ;
// - Morphing fluide en GlassComposer pour « Citer » ou « Annoter ».
// =====================================================================

import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { SelectionInfo } from '@/components/article/html-blocks';
import { GlassComposer } from '@/components/composer/glass-composer';
import {
  NATIVE_RADII,
  NativeGlassSurface,
  NativeSegmentedControl,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { useReduceMotion } from '@/hooks/use-user-settings';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { enqueueHighlightCreate, flushPendingHighlights } from '@/lib/highlight-queue';
import { t } from '@/lib/i18n';
import { feedKeys, type Highlight } from '@qoe/sdk/mobile';

type PopoverMode = 'toolbar' | 'quote' | 'note';

const POPOVER_HEIGHT = 40;
const CARET_HEIGHT = 6;
const LINE_HEIGHT = 28.5;

export function SelectionPopover({
  selection,
  articleId,
  onClose,
  allowPublicAnnotations = true,
  fontScale = 1,
}: {
  selection: SelectionInfo;
  articleId: string;
  onClose: () => void;
  allowPublicAnnotations?: boolean;
  fontScale?: number;
}) {
  const queryClient = useQueryClient();
  const reduceMotion = useReduceMotion();
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(() => Math.max(0, windowWidth - 32));
  const [mode, setMode] = useState<PopoverMode>('toolbar');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');

  const scaledLineHeight = Math.round(LINE_HEIGHT * fontScale);
  const isAbove = selection.y >= 46 + scaledLineHeight;
  const toolbarTop = isAbove
    ? Math.max(
        8,
        Math.round(selection.y - scaledLineHeight / 2 - POPOVER_HEIGHT - CARET_HEIGHT - 6)
      )
    : Math.max(8, Math.round(selection.y + scaledLineHeight / 2 + 6));

  const showVisibility = mode === 'note' && allowPublicAnnotations;
  const composerTop =
    selection.y >= (showVisibility ? 224 : 180)
      ? Math.max(8, Math.round(selection.y - (showVisibility ? 214 : 170)))
      : Math.max(8, Math.round(selection.y + 24));

  const top = mode === 'toolbar' ? toolbarTop : composerTop;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['highlights', articleId] });
    void queryClient.invalidateQueries({ queryKey: ['article-annotations', articleId] });
    void queryClient.invalidateQueries({ queryKey: ['library', 'highlights'] });
    void queryClient.invalidateQueries({ queryKey: feedKeys.all });
  };

  /** Surligner : INSTANTANÉ — enregistrement local + synchro différée. */
  const handleHighlight = async () => {
    try {
      await enqueueHighlightCreate({
        articleId,
        text: selection.text,
        quoteOrdinal: selection.index,
        isPublic: false,
      });
      void flushPendingHighlights();
      playHaptic('Medium');
      Toast.show(t('article.selection_highlight_done', 'Passage surligné'), 'success');
      onClose();
    } catch {
      Toast.show(t('article.selection_error', "Impossible d'envoyer"), 'error');
    }
  };

  const handleCopy = async () => {
    try {
      await Clipboard.setStringAsync(selection.text);
      Toast.show(t('article.selection_copied', 'Extrait copié dans le presse-papiers'), 'success');
    } catch {
      Toast.show(t('article.selection_error', "Impossible d'envoyer"), 'error');
    }
    onClose();
  };

  const handleSubmitNote = async (note: string) => {
    const trimmed = note.trim();
    if (visibility === 'public') {
      if (!allowPublicAnnotations) {
        throw new Error(
          t(
            'annotations.public_disabled',
            'Les annotations publiques sont désactivées pour cet article.'
          )
        );
      }
      if (!trimmed) {
        throw new Error(
          t('annotations.public_note_required', 'Écrivez une note pour publier une annotation.')
        );
      }
      const res = await apiClient.createHighlight(articleId, {
        text: selection.text,
        note: trimmed,
        isPublic: true,
        quoteOrdinal: selection.index,
      });
      if (!res.ok) {
        throw new Error(res.error || t('article.selection_error', "Impossible d'envoyer"));
      }
      invalidate();
      queryClient.setQueryData<Highlight[]>(['highlights', articleId], (old) => [
        ...(old ?? []).filter((item) => item.id !== res.data.id),
        res.data,
      ]);
      Toast.show(t('annotations.public_note_done', 'Annotation publiée'), 'success');
      onClose();
      return;
    }
    try {
      await enqueueHighlightCreate({
        articleId,
        text: selection.text,
        note: trimmed,
        quoteOrdinal: selection.index,
        isPublic: false,
      });
      void flushPendingHighlights();
      Toast.show(t('article.selection_note_done', 'Annotation ajoutée'), 'success');
      onClose();
    } catch {
      Toast.show(t('article.selection_error', "Impossible d'envoyer"), 'error');
    }
  };

  const handleSubmitQuote = async (commentary: string) => {
    const res = await apiClient.createThought(commentary.trim(), {
      quotedArticleId: articleId,
      quotedExcerpt: selection.text,
    });
    if (!res.ok) throw new Error(res.error);
    invalidate();
    Toast.show(t('article.selection_quote_done', 'Extrait cité dans une pensée'), 'success');
    onClose();
  };

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.springify().damping(18).stiffness(260)}
      exiting={reduceMotion ? undefined : FadeOutDown.duration(120)}
      style={[styles.wrap, { top }]}
      pointerEvents="box-none"
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && Math.abs(w - containerWidth) > 1) {
          setContainerWidth(w);
        }
      }}
    >
      {mode === 'toolbar' ? (
        <CalloutMenu
          isAbove={isAbove}
          targetX={selection.x}
          containerWidth={containerWidth}
          onHighlight={() => void handleHighlight()}
          onQuote={() => {
            playHaptic('Light');
            setMode('quote');
          }}
          onAnnotate={() => {
            playHaptic('Light');
            setMode('note');
          }}
          onCopy={() => void handleCopy()}
        />
      ) : (
        <View
          style={styles.composerWrap}
          collapsable={false}
          onStartShouldSetResponder={() => true}
        >
          {showVisibility ? (
            <View style={styles.visibilityRow}>
              <NativeSegmentedControl
                options={[
                  { key: 'private', label: t('annotations.visibility_private', 'Privée') },
                  { key: 'public', label: t('annotations.visibility_public', 'Publique') },
                ]}
                value={visibility}
                onChange={setVisibility}
              />
            </View>
          ) : null}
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
                text={selection.text}
                onCancel={() => {
                  playHaptic('Light');
                  setMode('toolbar');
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

// ─── Menu Callout Liquid Glass ─────────────────────────────────────────

interface CalloutMenuProps {
  isAbove: boolean;
  targetX?: number;
  containerWidth: number;
  onHighlight: () => void;
  onQuote: () => void;
  onAnnotate: () => void;
  onCopy: () => void;
}

function CalloutMenu({
  isAbove,
  targetX,
  containerWidth,
  onHighlight,
  onQuote,
  onAnnotate,
  onCopy,
}: CalloutMenuProps) {
  const { palette, scheme, highContrast } = useNativeTheme();
  const [pillWidth, setPillWidth] = useState(296);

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
      style={[
        styles.calloutContainer,
        {
          left: Math.round(pillLeft),
          width: pillWidth,
        },
      ]}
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
          if (w > 0 && Math.abs(w - pillWidth) > 1) {
            setPillWidth(w);
          }
        }}
      >
        <NativeGlassSurface
          tier="chrome"
          borderRadius={NATIVE_RADII.md}
          colorScheme={scheme}
          interactive
          style={styles.calloutPill}
        >
          <CalloutMenuItem
            label={t('article.selection_highlight', 'Surligner')}
            onPress={onHighlight}
            textColor={palette.text}
            pressedBg={pressedBg}
          />
          <View style={[styles.separator, { backgroundColor: separatorColor }]} />
          <CalloutMenuItem
            label={t('article.selection_quote', 'Citer')}
            onPress={onQuote}
            textColor={palette.text}
            pressedBg={pressedBg}
          />
          <View style={[styles.separator, { backgroundColor: separatorColor }]} />
          <CalloutMenuItem
            label={t('article.selection_note', 'Annoter')}
            onPress={onAnnotate}
            textColor={palette.text}
            pressedBg={pressedBg}
          />
          <View style={[styles.separator, { backgroundColor: separatorColor }]} />
          <CalloutMenuItem
            label={t('article.selection_copy', 'Copier')}
            onPress={onCopy}
            textColor={palette.text}
            pressedBg={pressedBg}
          />
        </NativeGlassSurface>
      </View>
      {isAbove ? (
        <View style={[styles.caretDown, { borderTopColor: caretColor, marginLeft: caretLeft }]} />
      ) : null}
    </View>
  );
}

function CalloutMenuItem({
  label,
  onPress,
  textColor,
  pressedBg,
}: {
  label: string;
  onPress: () => void;
  textColor: string;
  pressedBg: string;
}) {
  return (
    <Pressable
      onPress={() => {
        playHaptic('Light');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: pressedBg }]}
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
  composerWrap: {
    width: '100%',
    minHeight: 50,
  },
  visibilityRow: {
    alignSelf: 'flex-start',
    marginBottom: 8,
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
