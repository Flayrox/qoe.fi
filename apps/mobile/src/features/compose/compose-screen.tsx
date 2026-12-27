import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import {
  AlertTriangle,
  BarChart2,
  Calendar,
  ChevronDown,
  FileText,
  Globe,
  ImagePlus,
  Plus,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { normalizeThought } from '@/components/thought/normalize';
import {
  REPLY_RESTRICTIONS,
  REPLY_RESTRICTION_ICONS,
  REPLY_RESTRICTION_SF_SYMBOLS,
  getReplyRestrictionLabel,
  getReplyRestrictionShortLabel,
  isReplyRestriction,
  type ReplyRestriction,
} from '@/components/thought/who-can-reply';
import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeAvatar,
  NativeButton,
  NativeDropdownMenu,
  NativeInlineMessage,
  NativeKeyboardAvoidingView,
  NativeSheet,
  NativeSpinner,
  NativeText,
  NativeTextField,
  NativeUserHandle,
  Toast,
  useNativeTheme,
  type NativeMenuAction,
  type NativeSheetGroup,
} from '@/components/ui';
import { calculateWeightedCharCount } from '@/features/compose/char-count';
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
// - Toile d'écriture nue 100 % opaque (aucun cadre/bordure autour du TextInput).
// - Comptage pondéré exact (parité Go `validateContentLen`) + anneau SVG.
// - Vocabulaire `replyRestriction` aligné sur Go (`everyone`, `subscribers`,
//   `following`, `mentioned`) avec pilule visible au-dessus du clavier.
// - Réciprocité complète : image, sondage avec durée, avertissement contenu
//   (`triggerWarning`), brouillons `mention:*` isolés et confirmation d'abandon.
// - Contrats E2E préservés (`parcours.spec.ts`) : placeholder exact
//   `'Exprimez votre pensée…'` et libellé exact `Brouillons ({count})`.
// =====================================================================

const DEFAULT_MAX_LENGTH = PENSEE_CHAR_LIMIT;
const TRIGGER_WARNING_MAX_LENGTH = 120;

const POLL_DURATION_OPTIONS: readonly { hours: number; label: string }[] = [
  { hours: 1, label: '1 h' },
  { hours: 6, label: '6 h' },
  { hours: 24, label: '24 h' },
  { hours: 72, label: '3 j' },
  { hours: 168, label: '7 j' },
];

export function ComposeScreen({
  parentId,
  replyingTo,
  parentContent,
  repostId,
  quotedAuthor,
  quotedText,
  quotedArticleId,
  quotedArticleTitle,
  quotedArticleAuthor,
  quotedArticleDomain,
  quotedArticleImage,
  mention,
  initialText,
}: {
  parentId?: string;
  replyingTo?: string;
  parentContent?: string;
  repostId?: string;
  quotedAuthor?: string;
  quotedText?: string;
  quotedArticleId?: string;
  quotedArticleTitle?: string;
  quotedArticleAuthor?: string;
  quotedArticleDomain?: string;
  quotedArticleImage?: string;
  mention?: string;
  initialText?: string;
}) {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { isCreator } = useStudioWorkspace();
  const serverLimits = useServerContentLimits();
  const MAX_LENGTH = serverLimits.penseeCharLimit ?? DEFAULT_MAX_LENGTH;
  const cleanMention = mention ? mention.replace(/^@/, '').trim() : '';
  const draftKey =
    parentId ??
    repostId ??
    (quotedArticleId ? `article:${quotedArticleId}` : null) ??
    (cleanMention ? `mention:${cleanMention}` : 'new');

  const initialDraftText = getDraft(draftKey)?.text;
  const hasTypedRef = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [text, setText] = useState(
    () => initialText ?? initialDraftText ?? (cleanMention ? `@${cleanMention} ` : '')
  );
  const [replyRestriction, setReplyRestriction] = useState<ReplyRestriction>('everyone');
  const [parentExpanded, setParentExpanded] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsVersion, setDraftsVersion] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollDurationHours, setPollDurationHours] = useState(24);
  const [pollError, setPollError] = useState<string | null>(null);
  const [warningEnabled, setWarningEnabled] = useState(false);
  const [triggerWarning, setTriggerWarning] = useState('');

  const isTopLevelThought = !parentId && !repostId && !quotedArticleId;
  const canAttachMedia = isTopLevelThought;

  // Charge le post parent / cité complet pour une vraie vue large (avatar,
  // nom, badge certifié, contenu intégral et image), avec fallback immédiat sur
  // les paramètres de route en cas de cache froid.
  const { data: parentPost } = useQuery({
    queryKey: ['feed', 'thought', parentId ?? ''],
    enabled: Boolean(parentId),
    staleTime: 30_000,
    queryFn: async () => {
      const res = await apiClient.getThought(parentId!);
      return res.ok ? normalizeThought(res.data) : null;
    },
  });

  const { data: quotedPost } = useQuery({
    queryKey: ['feed', 'thought', repostId ?? ''],
    enabled: Boolean(repostId),
    staleTime: 30_000,
    queryFn: async () => {
      const res = await apiClient.getThought(repostId!);
      return res.ok ? normalizeThought(res.data) : null;
    },
  });

  const resolvedParentHandle =
    parentPost?.author?.username?.replace(/^@/, '').trim() ||
    replyingTo?.replace(/^@/, '').trim() ||
    '';
  const resolvedParentContent = parentPost?.content?.trim() || parentContent?.trim() || '';
  const resolvedParentImage = parentPost?.imageUrl || null;
  const showParentCard = Boolean(
    parentId && (parentPost || resolvedParentHandle || resolvedParentContent)
  );

  const resolvedQuotedHandle =
    quotedPost?.author?.username?.replace(/^@/, '').trim() ||
    quotedAuthor?.replace(/^@/, '').trim() ||
    '';
  const resolvedQuotedContent = quotedPost?.content?.trim() || quotedText?.trim() || '';
  const showQuotedCard = Boolean(
    repostId && (quotedPost || resolvedQuotedHandle || resolvedQuotedContent)
  );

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

  // Suit l'état clavier pour ajuster la marge basse de la barre d'outils
  // (0 safe-area quand le clavier est ouvert, insets.bottom quand fermé).
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Quand on répond à un post, fait glisser le ScrollView vers la zone de saisie
  // dès que le parent est affiché et que le clavier s'ouvre.
  useEffect(() => {
    if (!parentId || !keyboardOpen) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
    return () => clearTimeout(timer);
  }, [parentId, keyboardOpen, parentPost?.id]);

  const hasUnsavedRichContent = Boolean(
    imageUrl ||
    (pollEnabled && pollOptions.some((o) => o.trim().length > 0)) ||
    (warningEnabled && triggerWarning.trim().length > 0)
  );

  const navigateAway = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const closeComposer = () => {
    playHaptic('Light');
    if (hasUnsavedRichContent) {
      Alert.alert(
        t('compose.discard_title', 'Abandonner la publication ?'),
        t(
          'compose.discard_rich_body',
          'L’image, le sondage ou l’avertissement de contenu ne sont pas enregistrés dans les brouillons locaux.'
        ),
        [
          { text: t('compose.keep_editing', 'Continuer'), style: 'cancel' },
          {
            text: t('compose.discard_confirm', 'Abandonner'),
            style: 'destructive',
            onPress: navigateAway,
          },
        ]
      );
      return;
    }
    navigateAway();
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
    const mentionFromDraft = draft.id.startsWith('mention:') ? draft.id.slice(8) : undefined;
    router.replace({
      pathname: '/compose',
      params: {
        ...(draft.parentId ? { parentId: draft.parentId } : {}),
        ...(draft.repostId ? { repostId: draft.repostId } : {}),
        ...(mentionFromDraft ? { mention: mentionFromDraft } : {}),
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
  const weightedCount = calculateWeightedCharCount(text);
  const canPost = trimmed.length > 0 && weightedCount <= MAX_LENGTH && !posting && !uploadingImage;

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

  const toggleWarning = () => {
    playHaptic('Selection');
    setWarningEnabled((value) => {
      if (value) setTriggerWarning('');
      return !value;
    });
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
    const cleanWarning = warningEnabled ? triggerWarning.trim() : '';
    try {
      const res = await apiClient.createThought(trimmed, {
        ...(parentId ? { parentId } : {}),
        ...(repostId ? { repostId } : {}),
        ...(quotedArticleId ? { quotedArticleId } : {}),
        ...(replyRestriction !== 'everyone' ? { replyRestriction } : {}),
        ...(canAttachMedia && imageUrl ? { imageUrl } : {}),
        ...(cleanWarning ? { triggerWarning: cleanWarning } : {}),
        ...(canAttachMedia && pollEnabled && cleanPollOptions.length >= 2
          ? { poll: { options: cleanPollOptions, durationHours: pollDurationHours } }
          : {}),
      });
      if (!res.ok) {
        setError(res.error);
        playHaptic('Error');
        return;
      }
      trackAnalyticsEvent(EVENTS.POST_CREATED, {
        length: weightedCount,
        kind: parentId ? 'reply' : repostId || quotedArticleId ? 'quote' : 'thought',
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
      navigateAway();
    } finally {
      setPosting(false);
    }
  };

  const ActiveReplyIcon = REPLY_RESTRICTION_ICONS[replyRestriction] ?? Globe;
  // iOS présente `/compose` en modale sheet (déjà sous la Dynamic Island) :
  // ajouter insets.top créait ~67pt de vide inutile au-dessus de l'en-tête.
  const headerTopPadding = Platform.OS === 'ios' ? 14 : insets.top + 8;
  const toolbarBottomPadding = keyboardOpen ? 8 : Math.max(insets.bottom, 10);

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
              : draft.id.startsWith('mention:')
                ? t('compose.draft_kind_mention', 'Mention')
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

  const replyMenuActions: NativeMenuAction[] = REPLY_RESTRICTIONS.map((key) => ({
    id: key,
    title: getReplyRestrictionLabel(key),
    icon: REPLY_RESTRICTION_ICONS[key],
    sfSymbol: REPLY_RESTRICTION_SF_SYMBOLS[key],
    selected: key === replyRestriction,
  }));

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {/* ─── En-tête minimaliste façon X (unique bouton Publier) ─── */}
      <View
        style={[
          styles.header,
          {
            paddingTop: headerTopPadding,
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
          ) : repostId || quotedArticleId ? (
            <NativeText variant="footnoteStrong" tone="secondary" numberOfLines={1}>
              {quotedArticleId
                ? t('compose.mode_quote_article', 'Citer l’article')
                : t('compose.mode_quote', 'Citer')}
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

      {/* ─── Flux flex unique : le ScrollView se redimensionne avec le clavier ─── */}
      <NativeKeyboardAvoidingView behavior="padding" automaticOffset style={styles.flex}>
        {/* ─── Toile d'écriture nue façon X (zéro cadre ni bordure) ─── */}
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {showParentCard ? (
            <View style={styles.replyContextRow}>
              <View style={styles.replyRailWrap}>
                <NativeAvatar
                  size="feed"
                  user={{
                    id: parentPost?.author?.id,
                    name: parentPost?.author?.name || resolvedParentHandle,
                    username: resolvedParentHandle,
                    logoUrl: parentPost?.author?.logoUrl,
                  }}
                />
                <View style={[styles.replyLine, { backgroundColor: palette.borderStrong }]} />
              </View>
              <View style={styles.replyContextBody}>
                <NativeUserHandle
                  user={{
                    name: parentPost?.author?.name ?? undefined,
                    username: resolvedParentHandle || undefined,
                    isCertified: parentPost?.author?.isCertified,
                  }}
                  fallbackName={resolvedParentHandle ? `@${resolvedParentHandle}` : undefined}
                  size="sm"
                  handle="inline"
                  numberOfLines={1}
                />
                {resolvedParentContent ? (
                  <Pressable
                    onPress={() => setParentExpanded((value) => !value)}
                    accessibilityRole="button"
                  >
                    <NativeText
                      variant="postBody"
                      color={palette.text}
                      numberOfLines={parentExpanded ? undefined : 6}
                    >
                      {resolvedParentContent}
                    </NativeText>
                  </Pressable>
                ) : null}
                {resolvedParentImage ? (
                  <Image
                    source={{ uri: resolvedParentImage }}
                    style={[styles.parentImagePreview, { borderColor: palette.border }]}
                    contentFit="cover"
                    accessibilityLabel={t('compose.parent_image_label', 'Image du post parent')}
                  />
                ) : null}
                {resolvedParentHandle ? (
                  <NativeText variant="caption" tone="secondary" style={styles.replyingToTag}>
                    {t('compose.replying_to', 'En réponse à')}{' '}
                    <NativeText variant="caption" color={palette.primary}>
                      @{resolvedParentHandle}
                    </NativeText>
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
                variant="bare"
                value={text}
                onChangeText={(value) => {
                  hasTypedRef.current = true;
                  setText(value);
                  if (error) setError(null);
                  saveDraft({ id: draftKey, text: value, parentId, repostId });
                  void persistDrafts();
                  setDraftsVersion((prev) => prev + 1);
                }}
                placeholder={t('compose.placeholder', 'Exprimez votre pensée…')}
                accessibilityLabel={t('compose.placeholder', 'Exprimez votre pensée…')}
                multiline
                autoFocus
                scrollEnabled={false}
                inputStyle={styles.composerInput}
              />
            </View>
          </View>

          {error ? (
            <View style={styles.inlineSection}>
              <NativeInlineMessage message={error} tone="danger" />
            </View>
          ) : null}

          {/* Avertissement de contenu (optionnel, aligné sur Go API max 120 car.) */}
          {warningEnabled ? (
            <View
              style={[
                styles.warningBox,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.warning,
                },
              ]}
            >
              <View style={styles.warningHeader}>
                <View style={styles.warningTitleRow}>
                  <AlertTriangle size={14} color={palette.warning} strokeWidth={2.2} />
                  <NativeText variant="footnoteStrong" color={palette.warning}>
                    {t('compose.trigger_warning_title', 'Avertissement de contenu')}
                  </NativeText>
                </View>
                <Pressable
                  onPress={toggleWarning}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('compose.remove_warning', 'Retirer l’avertissement')}
                >
                  <X size={16} color={palette.textSecondary} strokeWidth={2.1} />
                </Pressable>
              </View>
              <NativeTextField
                value={triggerWarning}
                onChangeText={setTriggerWarning}
                placeholder={t(
                  'compose.trigger_warning_placeholder',
                  'Ex. spoiler, sujet sensible…'
                )}
                accessibilityLabel={t('compose.trigger_warning_title', 'Avertissement de contenu')}
                maxLength={TRIGGER_WARNING_MAX_LENGTH}
              />
            </View>
          ) : null}

          {/* Aperçu complet de la pensée citée */}
          {showQuotedCard ? (
            <View
              style={[
                styles.quoteBox,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.quoteAuthorRow}>
                <NativeAvatar
                  size="2xs"
                  user={{
                    id: quotedPost?.author?.id,
                    name: quotedPost?.author?.name || resolvedQuotedHandle,
                    username: resolvedQuotedHandle,
                    logoUrl: quotedPost?.author?.logoUrl,
                  }}
                />
                <NativeUserHandle
                  user={{
                    name: quotedPost?.author?.name ?? undefined,
                    username: resolvedQuotedHandle || undefined,
                    isCertified: quotedPost?.author?.isCertified,
                  }}
                  fallbackName={resolvedQuotedHandle ? `@${resolvedQuotedHandle}` : undefined}
                  size="xs"
                  handle="inline"
                  numberOfLines={1}
                  style={styles.flex}
                />
              </View>
              {resolvedQuotedContent ? (
                <NativeText variant="footnote" tone="secondary" numberOfLines={4}>
                  {resolvedQuotedContent}
                </NativeText>
              ) : null}
            </View>
          ) : null}

          {/* Aperçu sobre de l'article cité */}
          {quotedArticleId && quotedArticleTitle ? (
            <View
              style={[
                styles.quoteBox,
                styles.quotedArticleRow,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.quotedArticleText}>
                <NativeText variant="caption" tone="tertiary" numberOfLines={1}>
                  {[quotedArticleDomain, quotedArticleAuthor].filter(Boolean).join(' · ') ||
                    'qoe.fi'}
                </NativeText>
                <NativeText variant="bodyStrong" numberOfLines={2}>
                  {quotedArticleTitle}
                </NativeText>
              </View>
              {quotedArticleImage ? (
                <Image
                  source={{ uri: quotedArticleImage }}
                  style={styles.quotedArticleThumb}
                  contentFit="cover"
                />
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

          {/* Sondage + durée */}
          {canAttachMedia && pollEnabled ? (
            <View
              style={[
                styles.pollBox,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={styles.pollHeader}>
                <NativeText variant="footnoteStrong">
                  {t('compose.poll_title', 'Sondage')}
                </NativeText>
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
                      accessibilityLabel={t(
                        'compose.poll_remove_option_n',
                        'Retirer l’option {n}',
                        {
                          n: index + 1,
                        }
                      )}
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

              {/* Durée du scrutin (parité Go API `durationHours`) */}
              <View style={[styles.pollDurationRow, { borderTopColor: palette.border }]}>
                <NativeText variant="caption" tone="secondary">
                  {t('compose.poll_duration', 'Durée')}
                </NativeText>
                <View style={styles.pollDurationChips}>
                  {POLL_DURATION_OPTIONS.map((opt) => {
                    const selected = pollDurationHours === opt.hours;
                    return (
                      <Pressable
                        key={opt.hours}
                        onPress={() => {
                          playHaptic('Selection');
                          setPollDurationHours(opt.hours);
                        }}
                        style={[
                          styles.durationChip,
                          {
                            backgroundColor: selected
                              ? palette.primarySoft
                              : palette.surfaceElevated,
                            borderColor: selected ? palette.primary : palette.border,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <NativeText
                          variant="micro"
                          color={selected ? palette.primary : palette.textSecondary}
                          tabularNums
                        >
                          {opt.label}
                        </NativeText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {pollError ? (
                <NativeText variant="caption" tone="danger">
                  {pollError}
                </NativeText>
              ) : null}
            </View>
          ) : null}
        </ScrollView>

        {/* ─── Barre en flux normal (jamais par-dessus le ScrollView) ─── */}
        <View
          style={[
            styles.replyStrip,
            {
              backgroundColor: palette.background,
              borderTopColor: palette.border,
            },
          ]}
        >
          <NativeDropdownMenu
            actions={replyMenuActions}
            title={t('reply.who', 'Qui peut répondre ?')}
            onSelect={(id) => {
              if (isReplyRestriction(id)) {
                setReplyRestriction(id);
              }
            }}
          >
            <View
              accessibilityRole="button"
              accessibilityLabel={getReplyRestrictionLabel(replyRestriction)}
              style={[
                styles.replyStripBtn,
                replyRestriction !== 'everyone' ? { backgroundColor: palette.primarySoft } : null,
              ]}
            >
              <ActiveReplyIcon size={14} color={palette.primary} strokeWidth={2.1} />
              <NativeText
                variant="caption"
                color={palette.primary}
                numberOfLines={1}
                style={styles.replyStripLabel}
              >
                {replyRestriction === 'everyone'
                  ? getReplyRestrictionLabel(replyRestriction)
                  : getReplyRestrictionShortLabel(replyRestriction)}
              </NativeText>
              <ChevronDown size={13} color={palette.primary} strokeWidth={2.2} />
            </View>
          </NativeDropdownMenu>
        </View>

        <View
          style={[
            styles.toolbar,
            {
              backgroundColor: palette.background,
              borderTopColor: palette.border,
              paddingBottom: toolbarBottomPadding,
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
              onPress={toggleWarning}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={
                warningEnabled
                  ? t('compose.remove_warning', 'Retirer l’avertissement')
                  : t('compose.add_warning', 'Ajouter un avertissement de contenu')
              }
              style={({ pressed }) => [
                styles.toolBtn,
                warningEnabled ? { backgroundColor: palette.primarySoft } : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <AlertTriangle
                size={19}
                color={warningEnabled ? palette.warning : palette.textSecondary}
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

          <CharProgress count={weightedCount} max={MAX_LENGTH} />
        </View>
      </NativeKeyboardAvoidingView>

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
    gap: 6,
  },
  replyLine: {
    width: 2,
    flex: 1,
    minHeight: 28,
    borderRadius: 1,
  },
  replyContextBody: {
    flex: 1,
    gap: 6,
    paddingBottom: 14,
  },
  parentImagePreview: {
    width: '100%',
    maxHeight: 124,
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  replyingToTag: {
    marginTop: 2,
  },
  quoteAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quotedArticleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  quotedArticleText: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  quotedArticleThumb: {
    width: 60,
    height: 60,
    borderRadius: NATIVE_RADII.sm,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: NATIVE_SPACING.gutter,
  },
  inputColumn: {
    flex: 1,
    minWidth: 0,
    paddingTop: 4,
  },
  composerInput: {
    minHeight: 110,
    fontSize: 18,
    lineHeight: 25,
    letterSpacing: -0.1,
    textAlignVertical: 'top',
    paddingTop: 0,
    paddingBottom: 0,
  },
  inlineSection: {
    paddingLeft: 52,
  },
  warningBox: {
    marginLeft: 52,
    padding: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: NATIVE_SPACING.sm,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  warningTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
  pollDurationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: NATIVE_SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: NATIVE_SPACING.sm,
  },
  pollDurationChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  durationChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  replyStrip: {
    paddingHorizontal: NATIVE_SPACING.md,
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  replyStripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginLeft: -8,
    borderRadius: NATIVE_RADII.pill,
    borderCurve: 'continuous',
  },
  replyStripLabel: {
    fontWeight: '600',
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
