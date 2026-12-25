import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { SymbolView } from 'expo-symbols';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import { WhoCanReplyPicker, type ReplyRestriction } from '@/components/thought/who-can-reply';
import {
  ActionSheet,
  NativeButton,
  NativeCard,
  NativeScreen,
  NativeSpinner,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { CharProgress } from '@/features/compose/char-progress';
import { deleteDraft, getDraft, listDrafts, saveDraft } from '@/features/compose/drafts';
import { hydrateDrafts, persistDrafts } from '@/features/compose/drafts-storage';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { EVENTS } from '@qoe/analytics/events';
import { apiClient } from '@/lib/api';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';
import { feedKeys } from '@qoe/sdk/mobile';
import { PENSEE_CHAR_LIMIT } from '@qoe/schemas';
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
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsVersion, setDraftsVersion] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollError, setPollError] = useState<string | null>(null);
  const canAttachMedia = !parentId && !repostId;

  // Réhydrate les brouillons persistants (AsyncStorage) à l'ouverture.
  useEffect(() => {
    let cancelled = false;
    void hydrateDrafts().then(() => {
      if (cancelled) return;
      const stored = getDraft(draftKey);
      if (stored) setText(stored.text);
      setDraftsVersion((value) => value + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [draftKey]);

  const drafts = listDrafts();
  void draftsVersion;

  const openDraft = (id: string) => {
    setDraftsOpen(false);
    const draft = drafts.find((item) => item.id === id);
    if (!draft) return;
    if (draft.id === draftKey) {
      setText(draft.text);
      return;
    }
    router.replace({
      pathname: '/compose',
      params: {
        ...(draft.parentId ? { parentId: draft.parentId } : {}),
        ...(draft.repostId ? { repostId: draft.repostId } : {}),
      },
    });
  };

  const removeDraft = (id: string) => {
    deleteDraft(id);
    void persistDrafts();
    setDraftsVersion((value) => value + 1);
  };

  const trimmed = text.trim();
  const canPost = trimmed.length > 0 && trimmed.length <= MAX_LENGTH && !posting && !uploadingImage;

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploadingImage(true);
    setError(null);
    try {
      const url = await uploadImage(
        {
          uri: asset.uri,
          mimeType: asset.mimeType,
          fileSize: asset.fileSize,
          width: asset.width,
          height: asset.height,
        },
        'thoughts'
      );
      setImageUrl(url);
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('compose.image_upload_error', 'Envoi de l’image impossible'),
        'error'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const updatePollOption = (index: number, value: string) => {
    setPollOptions((current) => current.map((opt, i) => (i === index ? value : opt)));
    if (pollError) setPollError(null);
  };

  const removePollOption = (index: number) => {
    setPollOptions((current) =>
      current.length <= 2 ? current : current.filter((_, i) => i !== index)
    );
    if (pollError) setPollError(null);
  };

  const addPollOption = () => {
    setPollOptions((current) => (current.length >= 6 ? current : [...current, '']));
  };

  const togglePoll = () => {
    setPollEnabled((value) => !value);
    setPollError(null);
  };

  const submit = async () => {
    if (!canPost) return;
    setPosting(true);
    setError(null);
    let cleanPollOptions: string[] = [];
    if (canAttachMedia && pollEnabled) {
      cleanPollOptions = pollOptions.map((option) => option.trim()).filter(Boolean);
      if (cleanPollOptions.length < 2) {
        setPollError(t('compose.poll_min_options', 'Ajoutez au moins 2 options au sondage.'));
        setPosting(false);
        return;
      }
      if (cleanPollOptions.length > 6) {
        setPollError(t('compose.poll_max_options', 'Un sondage est limité à 6 options.'));
        setPosting(false);
        return;
      }
      if (cleanPollOptions.some((option) => option.length > 100)) {
        setPollError(
          t('compose.poll_option_too_long', 'Chaque option est limitée à 100 caractères.')
        );
        setPosting(false);
        return;
      }
      setPollError(null);
    }
    try {
      const res = await apiClient.createThought(trimmed, {
        ...(parentId ? { parentId } : {}),
        ...(repostId ? { repostId } : {}),
        ...(replyRestriction !== 'everyone' ? { replyRestriction } : {}),
        ...(canAttachMedia && imageUrl ? { imageUrl } : {}),
        ...(canAttachMedia && pollEnabled && cleanPollOptions.length >= 2
          ? { poll: { options: cleanPollOptions } }
          : {}),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      trackAnalyticsEvent(EVENTS.POST_CREATED, {
        length: trimmed.length,
        kind: parentId ? 'reply' : repostId ? 'quote' : 'thought',
      });
      setDraftsVersion((value) => value + 1);
      deleteDraft(draftKey);
      void persistDrafts();
      setDraftsVersion((value) => value + 1);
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
              void persistDrafts();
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

          {/* Médias : image de couverture et sondage (pensée principale uniquement) */}
          {canAttachMedia ? (
            <View style={styles.mediaZone}>
              <View style={styles.mediaActions}>
                <NativeButton
                  label={
                    uploadingImage
                      ? t('compose.image_uploading', 'Envoi de l’image…')
                      : t('compose.add_image', 'Ajouter une image')
                  }
                  onPress={() => void pickImage()}
                  variant="secondary"
                  size="sm"
                  loading={uploadingImage}
                  accessibilityLabel={t('compose.add_image', 'Ajouter une image')}
                />
                <NativeButton
                  label={
                    pollEnabled
                      ? t('compose.remove_poll', 'Retirer le sondage')
                      : t('compose.add_poll', 'Ajouter un sondage')
                  }
                  onPress={togglePoll}
                  variant="secondary"
                  size="sm"
                  accessibilityLabel={
                    pollEnabled
                      ? t('compose.remove_poll', 'Retirer le sondage')
                      : t('compose.add_poll', 'Ajouter un sondage')
                  }
                />
              </View>

              {imageUrl ? (
                <NativeCard variant="filled" padding="sm" style={styles.imageCard}>
                  <Image
                    source={{ uri: imageUrl }}
                    style={styles.imagePreview}
                    contentFit="cover"
                    accessibilityLabel={t(
                      'compose.image_preview_label',
                      'Aperçu de l’image jointe'
                    )}
                  />
                  <NativeButton
                    label={t('compose.remove_image', 'Retirer l’image')}
                    onPress={() => setImageUrl(null)}
                    variant="ghost"
                    size="sm"
                    accessibilityLabel={t('compose.remove_image', 'Retirer l’image')}
                  />
                </NativeCard>
              ) : null}

              {pollEnabled ? (
                <NativeCard variant="filled" padding="sm" style={styles.pollCard}>
                  <NativeText variant="footnoteStrong">
                    {t('compose.poll_title', 'Sondage')}
                  </NativeText>
                  {pollOptions.map((option, index) => (
                    <View key={`poll-option-${index}`} style={styles.pollOptionRow}>
                      <NativeTextField
                        value={option}
                        onChangeText={(value) => updatePollOption(index, value)}
                        label={t('compose.poll_option', 'Option {n}', { n: index + 1 })}
                        placeholder={t('compose.poll_option_placeholder', 'Réponse possible')}
                        accessibilityLabel={t('compose.poll_option', 'Option {n}', {
                          n: index + 1,
                        })}
                        maxLength={100}
                        containerStyle={styles.pollOptionField}
                      />
                      {pollOptions.length > 2 ? (
                        <NativeButton
                          label={t('compose.poll_remove_option', 'Retirer')}
                          onPress={() => removePollOption(index)}
                          variant="ghost"
                          size="sm"
                          accessibilityLabel={t(
                            'compose.poll_remove_option_n',
                            'Retirer l’option {n}',
                            { n: index + 1 }
                          )}
                        />
                      ) : null}
                    </View>
                  ))}
                  {pollOptions.length < 6 ? (
                    <NativeButton
                      label={t('compose.poll_add_option', 'Ajouter une option')}
                      onPress={addPollOption}
                      variant="ghost"
                      size="sm"
                      accessibilityLabel={t('compose.poll_add_option', 'Ajouter une option')}
                    />
                  ) : null}
                  {pollError ? (
                    <NativeText variant="footnote" tone="danger">
                      {pollError}
                    </NativeText>
                  ) : null}
                </NativeCard>
              ) : null}
            </View>
          ) : null}

          {/* Pied : restriction + compteur + bouton poster */}
          <View style={[styles.footer, { borderTopColor: palette.border }]}>
            <View style={styles.footerLeft}>
              {drafts.length > 0 ? (
                <NativeButton
                  label={t('compose.drafts_count', 'Brouillons ({count})', {
                    count: drafts.length,
                  })}
                  onPress={() => {
                    setDraftsVersion((value) => value + 1);
                    setDraftsOpen(true);
                  }}
                  variant="ghost"
                  size="sm"
                />
              ) : null}
              <WhoCanReplyPicker value={replyRestriction} onChange={setReplyRestriction} />
            </View>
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
      <ActionSheet
        visible={draftsOpen}
        title={t('compose.drafts_title', 'Brouillons')}
        onClose={() => setDraftsOpen(false)}
        groups={drafts.map((draft) => ({
          items: [
            {
              key: `open-${draft.id}`,
              label: `${draft.text.replace(/\s+/g, ' ').slice(0, 60)}${
                draft.text.length > 60 ? '…' : ''
              }`,
              icon: { ios: 'doc.text', android: 'description', web: 'description' } as const,
              onPress: () => openDraft(draft.id),
            },
            {
              key: `delete-${draft.id}`,
              label: t('compose.delete_draft', 'Supprimer ce brouillon'),
              icon: { ios: 'trash', android: 'delete', web: 'delete' } as const,
              destructive: true,
              onPress: () => removeDraft(draft.id),
            },
          ],
        }))}
      />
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
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: Spacing.one,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  postButton: {
    minWidth: 100,
  },
  mediaZone: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  mediaActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  imageCard: {
    gap: Spacing.two,
  },
  imagePreview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 12,
  },
  pollCard: {
    gap: Spacing.two,
  },
  pollOptionRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
  },
  pollOptionField: {
    flex: 1,
  },
});
