import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import {
  AtSign,
  Ban,
  BarChart2,
  Calendar,
  Check,
  ChevronDown,
  FileText,
  Globe,
  ImagePlus,
  Plus,
  SquarePen,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type ReplyRestriction } from '@/components/thought/who-can-reply';
import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeButton,
  NativeDropdownMenu,
  NativeInlineMessage,
  NativeKeyboardStickyView,
  NativeSheet,
  NativeSpinner,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
  type NativeSheetGroup,
  type NativeSheetItem,
} from '@/components/ui';
import { CharProgress } from '@/features/compose/char-progress';
import { deleteDraft, getDraft, listDrafts, saveDraft } from '@/features/compose/drafts';
import { hydrateDrafts, persistDrafts } from '@/features/compose/drafts-storage';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { useMe } from '@/hooks/use-me';
import { useServerContentLimits } from '@/hooks/use-server-content-limits';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { uploadImage } from '@/lib/upload';
import { EVENTS } from '@qoe/analytics/events';
import { PENSEE_CHAR_LIMIT } from '@qoe/schemas';
import { feedKeys } from '@qoe/sdk/mobile';

// =====================================================================
// ✍️ ComposeScreen — Compositeur unifié façon X (Design System v2)
// =====================================================================
// - Toile 100 % opaque (`palette.background`, #000 OLED / #FFF).
// - En-tête minimaliste : `Annuler` · sélecteur `Pensée ▾` (créateur) ·
//   unique bouton pilule `Publier` (zéro doublon en bas).
// - Barre d'outils collée au clavier (`NativeKeyboardStickyView`).
// - Contrats E2E préservés (`parcours.spec.ts`) : placeholder exact
//   `'Exprimez votre pensée…'` et libellé exact `Brouillons ({count})`.
// =====================================================================

const DEFAULT_MAX_LENGTH = PENSEE_CHAR_LIMIT;

const REPLY_ICONS: Record<ReplyRestriction, LucideIcon> = {
  everyone: Globe,
  followed: Users,
  mentioned: AtSign,
  nobody: Ban,
};

function getReplyLabel(restriction: ReplyRestriction): string {
  switch (restriction) {
    case 'followed':
      return t('reply.followed', 'Les comptes que je suis peuvent répondre');
    case 'mentioned':
      return t('reply.mentioned', 'Seuls les comptes mentionnés peuvent répondre');
    case 'nobody':
      return t('reply.nobody', 'Personne ne peut répondre');
    default:
      return t('reply.everyone', 'Tout le monde peut répondre');
  }
}

export function ComposeScreen({
  parentId,
  replyingTo,
  parentContent,
  repostId,
  quotedAuthor,
  quotedText,
  mention,
}: {
  parentId?: string;
  replyingTo?: string;
  parentContent?: string;
  repostId?: string;
  quotedAuthor?: string;
  quotedText?: string;
  mention?: string;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { isCreator } = useStudioWorkspace();
  const serverLimits = useServerContentLimits();
  const MAX_LENGTH = serverLimits.penseeCharLimit ?? DEFAULT_MAX_LENGTH;
  const cleanMention = mention ? mention.replace(/^@/, '').trim() : '';
  const draftKey = parentId ?? repostId ?? (cleanMention ? `mention:${cleanMention}` : 'new');

  const initialDraftText = getDraft(draftKey)?.text;
  const hasTypedRef = useRef(false);
  const [text, setText] = useState(
    () => initialDraftText ?? (cleanMention ? `@${cleanMention} ` : '')
  );
  const [replyRestriction, setReplyRestriction] = useState<ReplyRestriction>('everyone');
  const [replySheetOpen, setReplySheetOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsVersion, setDraftsVersion] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollError, setPollError] = useState<string | null>(null);

  const isTopLevelThought = !parentId && !repostId;
  const canAttachMedia = isTopLevelThought;

  // Réhydrate les brouillons persistants (AsyncStorage) à l'ouverture sans
  // écraser une saisie déjà commencée avant la fin de la lecture disque.
  useEffect(() => {
    let cancelled = false;
    void hydrateDrafts().then(() => {
      if (cancelled) return;
      if (!hasTypedRef.current) {
        const stored = getDraft(draftKey);
        if (stored) setText(stored.text);
      }
      setDraftsVersion((value) => value + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [draftKey]);

  const drafts = listDrafts();
  void draftsVersion;

  const closeComposer = () => {
    playHaptic('Light');
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const handleModeSelect = (actionId: string) => {
    if (actionId === 'article') {
      router.replace('/studio/articles/new' as Href);
    } else if (actionId === 'agenda') {
      router.replace('/studio/agenda' as Href);
    }
  };

  const modeActions: NativeMenuAction[] = [
    {
      id: 'thought',
      title: t('compose.mode_thought', 'Pensée'),
      icon: FileText,
      sfSymbol: 'text.bubble',
      selected: true,
    },
    {
      id: 'article',
      title: t('compose.mode_article', 'Nouvel article'),
      icon: SquarePen,
      sfSymbol: 'square.and.pencil',
    },
    {
      id: 'agenda',
      title: t('compose.mode_agenda', 'Agenda'),
      icon: Calendar,
      sfSymbol: 'calendar',
    },
  ];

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
    playHaptic('Light');
    deleteDraft(id);
    void persistDrafts();
    setDraftsVersion((value) => value + 1);
  };

  const trimmed = text.trim();
  const canPost = trimmed.length > 0 && trimmed.length <= MAX_LENGTH && !posting && !uploadingImage;

  const pickImage = async () => {
    if (!canAttachMedia || uploadingImage) return;
    playHaptic('Light');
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
      playHaptic('Success');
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
    playHaptic('Light');
    setPollOptions((current) => (current.length >= 6 ? current : [...current, '']));
  };

  const togglePoll = () => {
    if (!canAttachMedia) return;
    playHaptic('Selection');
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
        playHaptic('Error');
        return;
      }
      trackAnalyticsEvent(EVENTS.POST_CREATED, {
        length: trimmed.length,
        kind: parentId ? 'reply' : repostId ? 'quote' : 'thought',
      });
      deleteDraft(draftKey);
      void persistDrafts();
      setDraftsVersion((value) => value + 1);
      await queryClient.invalidateQueries({ queryKey: feedKeys.all });
      if (parentId) {
        await queryClient.invalidateQueries({ queryKey: feedKeys.thread(parentId) });
      }
      playHaptic('Success');
      Toast.show(t('compose.published_toast', 'Pensée publiée.'), 'success');
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/');
      }
    } finally {
      setPosting(false);
    }
  };

  const ActiveReplyIcon = REPLY_ICONS[replyRestriction] ?? Globe;
  const keyboardOpenedOffset = Math.max(insets.bottom - 10, 0);

  const draftSheetGroups: NativeSheetGroup[] = [];
  if (drafts.length > 0) {
    draftSheetGroups.push({
      title: t('compose.drafts_thoughts_section', 'Pensées en cours'),
      items: drafts.map((draft) => {
        const preview = draft.text.replace(/\s+/g, ' ').trim();
        return {
          key: `draft-${draft.id}`,
          label: `${preview.slice(0, 64)}${preview.length > 64 ? '…' : ''}`,
          description: draft.parentId
            ? t('compose.draft_kind_reply', 'Réponse')
            : draft.repostId
              ? t('compose.draft_kind_quote', 'Citation')
              : t('compose.draft_kind_thought', 'Pensée'),
          icon: FileText,
          onPress: () => openDraft(draft.id),
          right: (
            <Pressable
              onPress={() => removeDraft(draft.id)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('compose.delete_draft', 'Supprimer ce brouillon')}
              style={styles.draftDeleteBtn}
            >
              <Trash2 size={17} color={palette.destructive} strokeWidth={1.9} />
            </Pressable>
          ),
        };
      }),
    });
  }
  if (isCreator) {
    draftSheetGroups.push({
      title: t('compose.drafts_creator_section', 'Espace créateur'),
      items: [
        {
          key: 'creator-articles',
          label: t('compose.creator_articles_drafts', 'Brouillons d’articles'),
          icon: SquarePen,
          onPress: () => {
            setDraftsOpen(false);
            router.replace('/studio/articles' as Href);
          },
        },
        {
          key: 'creator-agenda',
          label: t('compose.creator_agenda', 'Agenda de publication'),
          icon: Calendar,
          onPress: () => {
            setDraftsOpen(false);
            router.replace('/studio/agenda' as Href);
          },
        },
      ],
    });
  }

  const replyItems: NativeSheetItem[] = (
    ['everyone', 'followed', 'mentioned', 'nobody'] as ReplyRestriction[]
  ).map((key) => {
    const Icon = REPLY_ICONS[key];
    const selected = key === replyRestriction;
    return {
      key,
      label: getReplyLabel(key),
      icon: <Icon size={18} color={selected ? palette.primary : palette.text} strokeWidth={1.9} />,
      right: selected ? <Check size={18} color={palette.primary} strokeWidth={2.2} /> : undefined,
      onPress: () => {
        playHaptic('Selection');
        setReplyRestriction(key);
        setReplySheetOpen(false);
      },
    };
  });

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── En-tête minimaliste façon X (unique bouton Publier) ─── */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            backgroundColor: palette.background,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <View style={styles.headerLeft}>
          <Pressable
            onPress={closeComposer}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel', 'Annuler')}
            style={({ pressed }) => [styles.cancelBtn, pressed ? styles.pressed : null]}
          >
            <NativeText variant="callout" tone="secondary">
              {t('common.cancel', 'Annuler')}
            </NativeText>
          </Pressable>
        </View>

        <View style={styles.headerCenter}>
          {isTopLevelThought && isCreator ? (
            <NativeDropdownMenu
              actions={modeActions}
              onSelect={handleModeSelect}
              title={t('compose.mode_menu_title', 'Format de publication')}
            >
              <View
                style={[
                  styles.modePill,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                ]}
              >
                <NativeText variant="footnoteStrong" numberOfLines={1}>
                  {t('compose.mode_thought', 'Pensée')}
                </NativeText>
                <ChevronDown size={14} color={palette.textSecondary} strokeWidth={2.2} />
              </View>
            </NativeDropdownMenu>
          ) : parentId ? (
            <NativeText variant="footnoteStrong" tone="secondary" numberOfLines={1}>
              {t('compose.mode_reply', 'Répondre')}
            </NativeText>
          ) : repostId ? (
            <NativeText variant="footnoteStrong" tone="secondary" numberOfLines={1}>
              {t('compose.mode_quote', 'Citer')}
            </NativeText>
          ) : null}
        </View>

        <View style={styles.headerRight}>
          <NativeButton
            label={t('compose.post', 'Publier')}
            onPress={() => void submit()}
            disabled={!canPost}
            loading={posting}
            variant="primary"
            size="sm"
            shape="pill"
            accessibilityLabel={t('compose.post', 'Publier')}
          />
        </View>
      </View>

      {/* ─── Toile d'écriture opaque fluide ─── */}
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {replyingTo ? (
          <View style={styles.replyContextRow}>
            <View style={styles.replyRailWrap}>
              <View style={[styles.replyLine, { backgroundColor: palette.borderStrong }]} />
            </View>
            <View style={styles.replyContextBody}>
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
          </View>
        ) : null}

        <View style={styles.composerRow}>
          <NativeAvatar
            size="feed"
            user={{
              id: me?.id,
              name: me?.name,
              username: me?.username,
              logoUrl: me?.logoUrl,
            }}
          />
          <View style={styles.inputColumn}>
            <NativeTextField
              value={text}
              onChangeText={(value) => {
                hasTypedRef.current = true;
                setText(value);
                if (error) setError(null);
                saveDraft({ text: value, parentId, repostId });
                void persistDrafts();
                setDraftsVersion((prev) => prev + 1);
              }}
              placeholder={t('compose.placeholder', 'Exprimez votre pensée…')}
              accessibilityLabel={t('compose.placeholder', 'Exprimez votre pensée…')}
              multiline
              maxLength={MAX_LENGTH + 50}
              autoFocus
              containerStyle={styles.textFieldContainer}
              inputStyle={styles.composerInput}
            />
          </View>
        </View>

        {error ? (
          <View style={styles.inlineSection}>
            <NativeInlineMessage message={error} tone="danger" />
          </View>
        ) : null}

        {/* Aperçu de la pensée citée */}
        {repostId && (quotedAuthor || quotedText) ? (
          <View
            style={[
              styles.quoteBox,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
          >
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
          </View>
        ) : null}

        {/* Aperçu image jointe */}
        {canAttachMedia && imageUrl ? (
          <View style={styles.inlineSection}>
            <View style={styles.imageFrame}>
              <Image
                source={{ uri: imageUrl }}
                style={[styles.imagePreview, { borderColor: palette.border }]}
                contentFit="cover"
                accessibilityLabel={t('compose.image_preview_label', 'Aperçu de l’image jointe')}
              />
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setImageUrl(null);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('compose.remove_image', 'Retirer l’image')}
                style={[styles.imageRemoveBtn, { backgroundColor: palette.mediaScrim }]}
              >
                <X size={16} color={palette.onMedia} strokeWidth={2.4} />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Sondage */}
        {canAttachMedia && pollEnabled ? (
          <View
            style={[
              styles.pollBox,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.pollHeader}>
              <NativeText variant="footnoteStrong">{t('compose.poll_title', 'Sondage')}</NativeText>
              <Pressable
                onPress={togglePoll}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('compose.remove_poll', 'Retirer le sondage')}
              >
                <X size={16} color={palette.textSecondary} strokeWidth={2.1} />
              </Pressable>
            </View>

            {pollOptions.map((option, index) => (
              <View key={`poll-option-${index}`} style={styles.pollOptionRow}>
                <NativeTextField
                  value={option}
                  onChangeText={(value) => updatePollOption(index, value)}
                  placeholder={t('compose.poll_option', 'Option {n}', { n: index + 1 })}
                  accessibilityLabel={t('compose.poll_option', 'Option {n}', { n: index + 1 })}
                  maxLength={100}
                  containerStyle={styles.flex}
                />
                {pollOptions.length > 2 ? (
                  <Pressable
                    onPress={() => removePollOption(index)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t('compose.poll_remove_option_n', 'Retirer l’option {n}', {
                      n: index + 1,
                    })}
                    style={styles.pollRemoveBtn}
                  >
                    <Trash2 size={16} color={palette.textSecondary} strokeWidth={1.9} />
                  </Pressable>
                ) : null}
              </View>
            ))}

            {pollOptions.length < 6 ? (
              <Pressable
                onPress={addPollOption}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('compose.poll_add_option', 'Ajouter une option')}
                style={styles.pollAddRow}
              >
                <Plus size={15} color={palette.primary} strokeWidth={2.2} />
                <NativeText variant="footnoteStrong" tone="brand">
                  {t('compose.poll_add_option', 'Ajouter une option')}
                </NativeText>
              </Pressable>
            ) : null}

            {pollError ? (
              <NativeText variant="caption" tone="danger">
                {pollError}
              </NativeText>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* ─── Barre d'outils compacte collée au clavier (120Hz) ─── */}
      <NativeKeyboardStickyView offset={{ closed: 0, opened: keyboardOpenedOffset }}>
        <View
          style={[
            styles.toolbar,
            {
              backgroundColor: palette.background,
              borderTopColor: palette.border,
              paddingBottom: Math.max(insets.bottom, 8),
            },
          ]}
        >
          <View style={styles.toolbarLeft}>
            {canAttachMedia ? (
              <>
                <Pressable
                  onPress={() => void pickImage()}
                  disabled={uploadingImage}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={t('compose.add_image', 'Ajouter une image')}
                  style={({ pressed }) => [
                    styles.toolBtn,
                    imageUrl ? { backgroundColor: palette.primarySoft } : null,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  {uploadingImage ? (
                    <NativeSpinner size="small" color={palette.primary} />
                  ) : (
                    <ImagePlus
                      size={20}
                      color={imageUrl ? palette.primary : palette.textSecondary}
                      strokeWidth={1.9}
                    />
                  )}
                </Pressable>

                <Pressable
                  onPress={togglePoll}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={
                    pollEnabled
                      ? t('compose.remove_poll', 'Retirer le sondage')
                      : t('compose.add_poll', 'Ajouter un sondage')
                  }
                  style={({ pressed }) => [
                    styles.toolBtn,
                    pollEnabled ? { backgroundColor: palette.primarySoft } : null,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <BarChart2
                    size={20}
                    color={pollEnabled ? palette.primary : palette.textSecondary}
                    strokeWidth={1.9}
                  />
                </Pressable>
              </>
            ) : null}

            <Pressable
              onPress={() => {
                playHaptic('Light');
                setReplySheetOpen(true);
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={getReplyLabel(replyRestriction)}
              style={({ pressed }) => [
                styles.toolBtn,
                replyRestriction !== 'everyone' ? { backgroundColor: palette.primarySoft } : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <ActiveReplyIcon
                size={19}
                color={replyRestriction !== 'everyone' ? palette.primary : palette.textSecondary}
                strokeWidth={1.9}
              />
            </Pressable>

            {drafts.length > 0 ? (
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setDraftsVersion((value) => value + 1);
                  setDraftsOpen(true);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('compose.drafts_count', 'Brouillons ({count})', {
                  count: drafts.length,
                })}
                style={({ pressed }) => [
                  styles.draftsPill,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                  },
                  pressed ? styles.pressed : null,
                ]}
              >
                <FileText size={14} color={palette.textSecondary} strokeWidth={2} />
                <NativeText variant="caption" color={palette.text} tabularNums numberOfLines={1}>
                  {t('compose.drafts_count', 'Brouillons ({count})', {
                    count: drafts.length,
                  })}
                </NativeText>
              </Pressable>
            ) : isCreator ? (
              <Pressable
                onPress={() => {
                  playHaptic('Light');
                  setDraftsOpen(true);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('compose.drafts_title', 'Brouillons')}
                style={({ pressed }) => [styles.toolBtn, pressed ? styles.pressed : null]}
              >
                <FileText size={19} color={palette.textSecondary} strokeWidth={1.9} />
              </Pressable>
            ) : null}
          </View>

          <CharProgress count={text.length} max={MAX_LENGTH} />
        </View>
      </NativeKeyboardStickyView>

      {/* ─── Sheet Brouillons (pensées locales + accès créateur) ─── */}
      <NativeSheet
        visible={draftsOpen}
        title={t('compose.drafts_title', 'Brouillons')}
        groups={draftSheetGroups}
        showCancel
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        onClose={() => setDraftsOpen(false)}
      />

      {/* ─── Sheet Qui peut répondre ─── */}
      <NativeSheet
        visible={replySheetOpen}
        title={t('reply.who', 'Qui peut répondre ?')}
        groups={[{ items: replyItems }]}
        bottomInset={insets.bottom}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        onClose={() => setReplySheetOpen(false)}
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
  pressed: {
    opacity: 0.72,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: NATIVE_SPACING.md,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  headerLeft: {
    minWidth: 76,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: NATIVE_SPACING.xs,
  },
  headerRight: {
    minWidth: 76,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  cancelBtn: {
    paddingVertical: 6,
    paddingRight: 8,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  scrollContent: {
    paddingHorizontal: NATIVE_SPACING.md,
    paddingTop: NATIVE_SPACING.md,
    paddingBottom: NATIVE_SPACING.xl,
    gap: NATIVE_SPACING.gutter,
  },
  replyContextRow: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.gutter,
  },
  replyRailWrap: {
    width: 40,
    alignItems: 'center',
    paddingTop: 4,
  },
  replyLine: {
    width: 2,
    flex: 1,
    minHeight: 24,
    borderRadius: 1,
  },
  replyContextBody: {
    flex: 1,
    gap: 2,
    paddingBottom: 4,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: NATIVE_SPACING.gutter,
  },
  inputColumn: {
    flex: 1,
    minWidth: 0,
  },
  textFieldContainer: {
    flex: 1,
  },
  composerInput: {
    minHeight: 160,
    fontSize: 17,
    lineHeight: 24,
    textAlignVertical: 'top',
  },
  inlineSection: {
    paddingLeft: 52,
  },
  quoteBox: {
    marginLeft: 52,
    padding: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  imageFrame: {
    position: 'relative',
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  imagePreview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  imageRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pollBox: {
    marginLeft: 52,
    padding: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: NATIVE_SPACING.sm,
  },
  pollHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pollOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  pollRemoveBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pollAddRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: NATIVE_SPACING.gutter,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: NATIVE_SPACING.sm,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  toolBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginLeft: 2,
  },
  draftDeleteBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
