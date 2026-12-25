import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { SymbolView } from 'expo-symbols';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { WhoCanReplyPicker, type ReplyRestriction } from '@/components/thought/who-can-reply';
import {
  NativeButton,
  NativeCard,
  NativeScreen,
  NativeSpinner,
  NativeText,
  NativeTextField,
  useNativeTheme,
} from '@/components/ui';
import { CharProgress } from '@/features/compose/char-progress';
import { deleteDraft, getDraft, saveDraft } from '@/features/compose/drafts';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import { feedKeys } from '@qoe/sdk/mobile';
import { PENSEE_CHAR_LIMIT } from '@qoe/config';
import { useServerContentLimits } from '@/hooks/use-server-content-limits';

// =====================================================================
// ✍️ ComposeScreen — Composer de pensée (modal)
// =====================================================================
// POST /v1/posts (createThought). Gère la réponse à une pensée (parentId),
// le compteur de caractères (PENSEE_CHAR_LIMIT, comme le web), et
// l'invalidation du cache feed + thread après envoi. Bouton « Poster »
// désactivé si vide.
// =====================================================================

const DEFAULT_MAX_LENGTH = PENSEE_CHAR_LIMIT;

export function ComposeScreen({
  parentId,
  replyingTo,
  parentContent,
  repostId,
  quotedAuthor,
  quotedText,
}: {
  parentId?: string;
  replyingTo?: string; // handle de la pensée à laquelle on répond
  parentContent?: string; // extrait de la pensée à laquelle on répond
  repostId?: string; // citation : id de la pensée référencée
  quotedAuthor?: string; // handle de l'auteur cité (aperçu)
  quotedText?: string; // extrait de la pensée citée (aperçu)
}) {
  const theme = useTheme();
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const serverLimits = useServerContentLimits();
  const MAX_LENGTH = serverLimits.penseeCharLimit ?? DEFAULT_MAX_LENGTH;
  const draftKey = parentId ?? repostId ?? 'new';
  const [text, setText] = useState(() => getDraft(draftKey)?.text ?? '');
  const [replyRestriction, setReplyRestriction] = useState<ReplyRestriction>('everyone');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = text.trim();
  const canPost = trimmed.length > 0 && trimmed.length <= MAX_LENGTH && !posting;

  const submit = async () => {
    if (!canPost) return;
    setPosting(true);
    setError(null);
    try {
      const res = await apiClient.createThought(trimmed, {
        ...(parentId ? { parentId } : {}),
        ...(repostId ? { repostId } : {}),
        ...(replyRestriction !== 'everyone' ? { replyRestriction } : {}),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      deleteDraft(draftKey);
      // Invalide le feed et le fil parent (si réponse).
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
      if (parentId) {
        await queryClient.invalidateQueries({ queryKey: feedKeys.thread(parentId) });
      }
      router.back();
    } finally {
      setPosting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('compose.title', 'Nouvelle pensée')}
        rightComponent={
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            onPress={() => void submit()}
            accessibilityLabel={t('compose.post', 'Publier')}
            icon={
              posting ? (
                <NativeSpinner size="small" color={theme.primary} />
              ) : (
                <SymbolView
                  name={{ ios: 'arrow.up.circle.fill', android: 'send', web: 'send' }}
                  size={26}
                  tintColor={canPost ? theme.primary : theme.textSecondary}
                  weight="bold"
                />
              )
            }
          />
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={88}
      >
        <NativeScreen edges={['bottom']} contentContainerStyle={styles.content}>
          {/* Contexte de réponse */}
          {replyingTo ? (
            <View style={styles.replyContext}>
              <NativeText variant="footnote" tone="secondary">
                {t('compose.replying_to', 'En réponse à')}{' '}
                <NativeText variant="footnoteStrong">@{replyingTo}</NativeText>
              </NativeText>
              {parentContent ? (
                <NativeText variant="footnote" tone="secondary" numberOfLines={3}>
                  {parentContent}
                </NativeText>
              ) : null}
            </View>
          ) : null}

          {/* Aperçu de la pensée citée (mode citation) */}
          {repostId && (quotedAuthor || quotedText) ? (
            <NativeCard variant="filled" padding="sm" style={styles.quotePreview}>
              {quotedAuthor ? (
                <NativeText variant="footnoteStrong" numberOfLines={1}>
                  @{quotedAuthor}
                </NativeText>
              ) : null}
              {quotedText ? (
                <NativeText variant="footnote" tone="secondary" numberOfLines={4}>
                  {quotedText}
                </NativeText>
              ) : null}
            </NativeCard>
          ) : null}

          {/* Zone de saisie */}
          <NativeTextField
            value={text}
            onChangeText={(v) => {
              setText(v);
              if (error) setError(null);
              saveDraft({ text: v, parentId, repostId });
            }}
            placeholder={t('compose.placeholder', 'Exprimez votre pensée…')}
            accessibilityLabel={t('compose.placeholder', 'Exprimez votre pensée…')}
            multiline
            maxLength={MAX_LENGTH + 50} // laisse de la marge pour afficher le dépassement
            autoFocus
            error={error}
            containerStyle={styles.flex}
            inputStyle={styles.input}
          />

          {/* Pied : restriction + compteur + bouton poster */}
          <View style={[styles.footer, { borderTopColor: palette.border }]}>
            <WhoCanReplyPicker value={replyRestriction} onChange={setReplyRestriction} />
            <View style={styles.footerRight}>
              <CharProgress count={text.length} max={MAX_LENGTH} />
              <NativeButton
                label={t('compose.post', 'Poster')}
                onPress={() => void submit()}
                disabled={!canPost}
                loading={posting}
                variant="primary"
                size="md"
                style={styles.postButton}
              />
            </View>
          </View>
        </NativeScreen>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingTop: 105,
  },
  replyContext: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: 4,
  },
  quotePreview: {
    marginHorizontal: Spacing.three,
    marginTop: Spacing.two,
    gap: Spacing.one,
    alignSelf: 'auto',
  },
  input: {
    minHeight: 180,
    fontSize: 18,
    lineHeight: 26,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  postButton: {
    minWidth: 100,
  },
});
