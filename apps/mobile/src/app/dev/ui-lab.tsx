// =====================================================================
// 🧪 /dev/ui-lab — Laboratoire UI mobile v2 (dev uniquement)
// =====================================================================
// Montre tous les composants de `@qoe/ui/native` v2 et les adaptateurs
// mobiles dans leurs variantes et états : OLED noir pur / Clair blanc pur /
// contraste renforcé / `creatorSurface` (sans indigo), Liquid Glass vs
// Contenu opaque, 9 tailles d'avatars, piles, flux, éditorial, feuilles,
// menus natifs, date picker, toast verre haut et lightbox multi-images.
// =====================================================================

import { router } from 'expo-router';
import {
  Bell,
  Bookmark,
  Copy,
  Ellipsis,
  Flame,
  Heart,
  Image as ImageIcon,
  Layers,
  Plus,
  Repeat2,
  Search,
  Share,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';

import { Lightbox } from '@/components/lightbox/lightbox';
import {
  Badge,
  CertifiedBadge,
  EmptyState,
  ErrorMessage,
  FAB,
  MediaBadge,
  NativeAccentProvider,
  NativeActionBar,
  NativeActionRow,
  NativeAvatar,
  NativeAvatarStack,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeDateTimePicker,
  NativeDivider,
  NativeDropdownMenu,
  NativeEditorialCard,
  NativeEmptyState,
  NativeErrorBanner,
  NativeErrorState,
  NativeFAB,
  NativeFeedRow,
  NativeFilterChip,
  NativeFootnote,
  NativeGlassGroup,
  NativeGlassSurface,
  NativeGlassView,
  NativeIconButton,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativePageHeader,
  NativeRoleBadge,
  NativeScreen,
  NativeSearchField,
  NativeSearchPill,
  NativeSegmentedControl,
  NativeSelectRow,
  NativeSheet,
  NativeSkeleton,
  NativeSpinner,
  NativeStickyTabs,
  NativeText,
  NativeTextField,
  NativeTimestamp,
  NativeToast,
  NativeToggleRow,
  NativeUIProvider,
  NativeUnreadDot,
  NativeUserHandle,
  NativeUserIdentity,
  NativeVerifiedBadge,
  PostFeedLoadingPlaceholder,
  PostLoadingPlaceholder,
  SkeletonCircle,
  SkeletonPill,
  SkeletonText,
  Toast,
  UnreadDot,
  NATIVE_AVATAR_SIZES,
  NATIVE_GLASS_RECIPE,
  NATIVE_RADII,
  NATIVE_SPACING,
  NATIVE_TEXT_VARIANTS,
  NATIVE_TOUCH,
  concentricRadius,
  resolveGlassRenderMode,
  resolveGlassTone,
  useNativeTheme,
  useReduceTransparency,
  type NativeAvatarRing,
  type NativeAvatarSize,
  type NativeBadgeTone,
  type NativeButtonVariant,
  type NativeIconButtonVariant,
  type NativeTextVariant,
} from '@/components/ui';
import {
  UI_LAB_SECTIONS,
  UI_LAB_SIGNATURE_COMPONENTS,
  UI_LAB_STATES,
  UI_LAB_TEXT_SCALES,
} from '@/features/dev/ui-lab-catalog';
import { t } from '@/lib/i18n';

type LabMode = 'light' | 'dark' | 'system';

const TEXT_VARIANTS = Object.keys(NATIVE_TEXT_VARIANTS) as NativeTextVariant[];
const AVATAR_SIZES = Object.keys(NATIVE_AVATAR_SIZES) as NativeAvatarSize[];
const AVATAR_RINGS: NativeAvatarRing[] = ['none', 'subtle', 'active', 'unread', 'selected'];
const BUTTON_VARIANTS: NativeButtonVariant[] = [
  'primary',
  'secondary',
  'outline',
  'ghost',
  'destructive',
];
const ICON_BUTTON_VARIANTS: NativeIconButtonVariant[] = [
  'plain',
  'glass',
  'filled',
  'outline',
  'primary',
  'destructive',
];
const BADGE_TONES: NativeBadgeTone[] = [
  'neutral',
  'brand',
  'success',
  'danger',
  'warning',
  'info',
  'outline',
];

const PALETTE_KEYS = [
  'background',
  'card',
  'surfaceElevated',
  'surfaceSelected',
  'creatorSurface',
  'creatorBorder',
  'text',
  'textSecondary',
  'textTertiary',
  'primary',
  'primaryPressed',
  'onPrimary',
  'engagementLike',
  'engagementRepost',
  'engagementBookmark',
  'destructive',
  'success',
  'warning',
  'info',
  'border',
  'borderStrong',
  'input',
  'skeleton',
] as const;

const DEMO_USERS = [
  { id: 'u1', name: 'Camille Martin', username: 'camille', isCertified: true },
  { id: 'u2', name: 'Léo Bernard', username: 'leo', isCertified: false },
  {
    id: 'u3',
    name: 'Média Clair',
    username: 'media-clair',
    type: 'MEDIA' as const,
    isCertified: true,
  },
  { id: 'u4', name: 'Nora Vasseur', username: 'nora', isCertified: false },
  { id: 'u5', name: 'Téo Laurent', username: 'teo', isCertified: false },
];

const DEMO_TIMESTAMP = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

function Section({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section} testID={id ? `lab-section-${id}` : undefined}>
      <View style={styles.sectionHeader}>
        <NativeText variant="heading">{title}</NativeText>
        {description ? (
          <NativeText variant="caption" tone="secondary">
            {description}
          </NativeText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={styles.wrapRow}>{children}</View>;
}

export default function UiLabRoute() {
  if (!__DEV__) {
    return (
      <NativeScreen padded edges={['top', 'bottom']}>
        <NativeEmptyState
          message={t(
            'dev.lab_prod',
            'Le laboratoire UI est disponible en développement uniquement.'
          )}
        />
      </NativeScreen>
    );
  }
  return <UiLabScreen />;
}

function UiLabScreen() {
  const appScheme = useColorScheme();
  const [mode, setMode] = useState<LabMode>(appScheme === 'light' ? 'light' : 'dark');
  useEffect(() => {
    setMode(appScheme === 'light' ? 'light' : 'dark');
  }, [appScheme]);
  const [fontScale, setFontScale] = useState<number>(1);
  const [highContrast, setHighContrast] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [search, setSearch] = useState('lecture');
  const [pillSearch, setPillSearch] = useState('');
  const [toggleA, setToggleA] = useState(true);
  const [toggleB, setToggleB] = useState(false);
  const [segment, setSegment] = useState('un');
  const [underlineSegment, setUnderlineSegment] = useState('deux');
  const [stickyTab, setStickyTab] = useState<'pensees' | 'reponses' | 'articles' | 'saved'>(
    'pensees'
  );
  const [selectedChip, setSelectedChip] = useState<'all' | 'articles' | 'pensees'>('all');
  const [liked, setLiked] = useState(true);
  const [reposted, setReposted] = useState(false);
  const [bookmarked, setBookmarked] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [demoDate, setDemoDate] = useState(() => new Date());

  return (
    <NativeUIProvider
      mode={mode}
      fontScale={fontScale}
      highContrast={highContrast}
      reduceMotion={reduceMotion}
    >
      <LabBody
        mode={mode}
        onModeChange={setMode}
        fontScale={fontScale}
        onFontScaleChange={setFontScale}
        highContrast={highContrast}
        onHighContrastChange={setHighContrast}
        reduceMotion={reduceMotion}
        onReduceMotionChange={setReduceMotion}
        search={search}
        onSearchChange={setSearch}
        pillSearch={pillSearch}
        onPillSearchChange={setPillSearch}
        toggleA={toggleA}
        onToggleA={setToggleA}
        toggleB={toggleB}
        onToggleB={setToggleB}
        segment={segment}
        onSegmentChange={setSegment}
        underlineSegment={underlineSegment}
        onUnderlineSegmentChange={setUnderlineSegment}
        stickyTab={stickyTab}
        onStickyTabChange={setStickyTab}
        selectedChip={selectedChip}
        onSelectedChipChange={setSelectedChip}
        liked={liked}
        onToggleLike={() => setLiked((v) => !v)}
        reposted={reposted}
        onToggleRepost={() => setReposted((v) => !v)}
        bookmarked={bookmarked}
        onToggleBookmark={() => setBookmarked((v) => !v)}
        sheetOpen={sheetOpen}
        onSheetOpenChange={setSheetOpen}
        lightboxOpen={lightboxOpen}
        onLightboxOpenChange={setLightboxOpen}
        demoDate={demoDate}
        onDemoDateChange={setDemoDate}
      />
    </NativeUIProvider>
  );
}

function LabBody({
  mode,
  onModeChange,
  fontScale,
  onFontScaleChange,
  highContrast,
  onHighContrastChange,
  reduceMotion,
  onReduceMotionChange,
  search,
  onSearchChange,
  pillSearch,
  onPillSearchChange,
  toggleA,
  onToggleA,
  toggleB,
  onToggleB,
  segment,
  onSegmentChange,
  underlineSegment,
  onUnderlineSegmentChange,
  stickyTab,
  onStickyTabChange,
  selectedChip,
  onSelectedChipChange,
  liked,
  onToggleLike,
  reposted,
  onToggleRepost,
  bookmarked,
  onToggleBookmark,
  sheetOpen,
  onSheetOpenChange,
  lightboxOpen,
  onLightboxOpenChange,
  demoDate,
  onDemoDateChange,
}: {
  mode: LabMode;
  onModeChange: (next: LabMode) => void;
  fontScale: number;
  onFontScaleChange: (next: number) => void;
  highContrast: boolean;
  onHighContrastChange: (next: boolean) => void;
  reduceMotion: boolean;
  onReduceMotionChange: (next: boolean) => void;
  search: string;
  onSearchChange: (next: string) => void;
  pillSearch: string;
  onPillSearchChange: (next: string) => void;
  toggleA: boolean;
  onToggleA: (next: boolean) => void;
  toggleB: boolean;
  onToggleB: (next: boolean) => void;
  segment: string;
  onSegmentChange: (next: string) => void;
  underlineSegment: string;
  onUnderlineSegmentChange: (next: string) => void;
  stickyTab: 'pensees' | 'reponses' | 'articles' | 'saved';
  onStickyTabChange: (next: 'pensees' | 'reponses' | 'articles' | 'saved') => void;
  selectedChip: 'all' | 'articles' | 'pensees';
  onSelectedChipChange: (next: 'all' | 'articles' | 'pensees') => void;
  liked: boolean;
  onToggleLike: () => void;
  reposted: boolean;
  onToggleRepost: () => void;
  bookmarked: boolean;
  onToggleBookmark: () => void;
  sheetOpen: boolean;
  onSheetOpenChange: (open: boolean) => void;
  lightboxOpen: boolean;
  onLightboxOpenChange: (open: boolean) => void;
  demoDate: Date;
  onDemoDateChange: (next: Date) => void;
}) {
  const { palette, scheme, highContrast: isHighContrast } = useNativeTheme();
  const reduceTransparency = useReduceTransparency();
  const renderMode = resolveGlassRenderMode({
    reduceTransparency,
    highContrast: isHighContrast,
  });

  const sectionTitles: Record<string, { title: string; description?: string }> = {
    controles: {
      title: 'Contrôles du labo',
      description:
        'Mode clair / OLED noir pur, contraste élevé, animations réduites, tailles de texte.',
    },
    surfaces: {
      title: 'Surfaces OLED, Clair, Contraste élevé & Créateur',
      description:
        'Contenu strictement opaque (blanc pur / noir OLED) · chrome flottant seul en Liquid Glass · facette Créateur sur creatorSurface sans indigo.',
    },
    typographie: {
      title: 'Double typographie (Newsreader & Système)',
      description: 'Variantes éditoriales serif + flux sans-serif + tabular-nums.',
    },
    couleurs: { title: 'Couleurs', description: 'Jetons de la palette native v2.' },
    boutons: {
      title: 'Boutons',
      description: 'Variantes × états (normal, pressé, désactivé, chargement).',
    },
    champs: {
      title: 'Champs & pilule de recherche',
      description: 'NativeTextField, NativeSearchField, NativeSearchPill (filled/glass).',
    },
    navigation: {
      title: 'Filtres, onglets sticky & horodatage',
      description: 'NativeFilterChip, NativeStickyTabs, NativeTimestamp.',
    },
    flux: {
      title: 'Flux social & cartes éditoriales',
      description:
        'NativeFeedRow, NativeActionBar (tabular-nums) et NativeEditorialCard (feed/hero/compact).',
    },
    verre: {
      title: 'Liquid Glass, NativeSheet & adaptateurs natifs',
      description:
        'NativeGlassGroup, tiers hero/chrome/tonal, concentricRadius, NativeSheet, Toast verre haut, menus natifs, date picker & Lightbox.',
    },
    cartes: { title: 'Cartes', description: 'Variantes, pressée, désactivée.' },
    listes: { title: 'Listes', description: 'Lignes, toggles, sélecteurs, actions, séparateurs.' },
    onglets: { title: 'Onglets segmentés', description: 'Pill, underline, pressé, désactivé.' },
    retours: {
      title: 'États & retours',
      description: 'Badges, vide, erreur, chargement, messages, toast.',
    },
    squelettes: { title: 'Squelettes de chargement' },
    conteneurs: { title: 'Conteneurs & en-têtes' },
    identite: {
      title: 'Identité unifiée & 9 tailles d’avatars',
      description:
        'NativeAvatar (9 tailles + anneaux), NativeAvatarStack (overlap/diagonal), handles 1-ligne, rôles.',
    },
    signature: { title: 'Éléments signature conservés' },
  };

  return (
    <NativeScreen
      scroll
      edges={['top', 'bottom']}
      padded
      contentContainerStyle={styles.scroll}
      scrollProps={{ stickyHeaderIndices: undefined }}
      testID="ui-lab"
    >
      <NativePageHeader
        title={t('dev.lab_title', 'Laboratoire UI')}
        subtitle={t('dev.lab_subtitle', 'Design System mobile v2 — dev uniquement')}
        right={
          <NativeButton
            label={t('dev.lab_close', 'Fermer')}
            onPress={() => router.back()}
            variant="ghost"
            size="sm"
          />
        }
      />

      <View style={styles.stateList}>
        {UI_LAB_STATES.map((state) => (
          <NativeText key={state} variant="micro" tone="tertiary">
            {state}
          </NativeText>
        ))}
      </View>

      {/* ─── Contrôles ─── */}
      <Section id="controles" {...sectionTitles.controles}>
        <NativeText variant="footnoteStrong">Thème</NativeText>
        <NativeSegmentedControl
          options={[
            { key: 'light', label: 'Clair' },
            { key: 'dark', label: 'OLED sombre' },
            { key: 'system', label: 'Système' },
          ]}
          value={mode}
          onChange={onModeChange}
        />
        <NativeText variant="footnoteStrong">Taille du texte</NativeText>
        <NativeSegmentedControl
          options={UI_LAB_TEXT_SCALES.map((scale) => ({
            key: String(scale),
            label: `${Math.round(scale * 100)} %`,
          }))}
          value={String(fontScale)}
          onChange={(next) => onFontScaleChange(Number(next))}
        />
        <NativeToggleRow
          label="Contraste renforcé (bascule le verre en opaque)"
          value={highContrast}
          onValueChange={onHighContrastChange}
        />
        <NativeToggleRow
          label="Réduire les animations"
          value={reduceMotion}
          onValueChange={onReduceMotionChange}
        />
      </Section>

      {/* ─── Surfaces OLED / Clair / Contraste élevé / Créateur ─── */}
      <Section id="surfaces" {...sectionTitles.surfaces}>
        <View
          style={[
            styles.surfacePreview,
            { backgroundColor: palette.background, borderColor: palette.border },
          ]}
        >
          <NativeText variant="overline" tone="secondary">
            CONTENU OPAQUE ({scheme === 'dark' ? 'OLED' : 'CLAIR'}
            {isHighContrast ? ' · CONTRASTE ÉLEVÉ' : ''})
          </NativeText>
          <NativeText variant="body">
            Le flux, les articles et les réglages vivent sur fond opaque pur sans transparence.
          </NativeText>
        </View>

        <NativeAccentProvider surfaceContext="creator">
          <View
            style={[
              styles.surfacePreview,
              {
                backgroundColor: palette.creatorSurface,
                borderColor: palette.creatorBorder,
              },
            ]}
          >
            <Row>
              <NativeBadge label="Facette Créateur" tone="brand" />
              <NativeRoleBadge role="creator" size="sm" />
              <NativeRoleBadge role="owner" size="sm" />
            </Row>
            <NativeText variant="body">
              Accent vermillon unique conservé — surface créateur chaude (`creatorSurface` /
              `creatorBorder`), sans thème indigo séparé.
            </NativeText>
            <Row>
              <NativeButton label="Publier" size="sm" onPress={() => {}} />
              <NativeButton label="Brouillons" variant="outline" size="sm" onPress={() => {}} />
            </Row>
          </View>
        </NativeAccentProvider>
      </Section>

      {/* ─── Identité & 9 tailles d'avatars + NativeAvatarStack ─── */}
      <Section id="identite" {...sectionTitles.identite}>
        <NativeText variant="footnoteStrong">
          NativeAvatar — 9 tailles (`NATIVE_AVATAR_SIZES`)
        </NativeText>
        <Row>
          {AVATAR_SIZES.map((size) => (
            <View key={size} style={styles.avatarCell}>
              <NativeAvatar user={DEMO_USERS[0]} size={size} />
              <NativeText variant="micro" tone="tertiary" tabularNums>
                {size} ({NATIVE_AVATAR_SIZES[size]})
              </NativeText>
            </View>
          ))}
        </Row>

        <NativeText variant="footnoteStrong">Anneaux (`ring`) & Squircle Média</NativeText>
        <Row>
          {AVATAR_RINGS.map((ring) => (
            <View key={String(ring)} style={styles.avatarCell}>
              <NativeAvatar user={DEMO_USERS[0]} size="md" ring={ring} />
              <NativeText variant="micro" tone="tertiary">
                {String(ring)}
              </NativeText>
            </View>
          ))}
          <View style={styles.avatarCell}>
            <NativeAvatar user={DEMO_USERS[2]} type="MEDIA" size="md" showCertified />
            <NativeText variant="micro" tone="tertiary">
              squircle
            </NativeText>
          </View>
          <View style={styles.avatarCell}>
            <NativeAvatar user={DEMO_USERS[0]} size="md" loading />
            <NativeText variant="micro" tone="tertiary">
              loading
            </NativeText>
          </View>
        </Row>

        <NativeText variant="footnoteStrong">
          NativeAvatarStack — `overlap` (+N) & `diagonal` (micro-badges)
        </NativeText>
        <Row>
          <NativeAvatarStack users={DEMO_USERS} totalCount={12} size={28} layout="overlap" />
          <NativeAvatarStack users={DEMO_USERS.slice(0, 2)} size={32} layout="overlap" />
          <NativeAvatarStack
            users={DEMO_USERS.slice(0, 2)}
            layout="diagonal"
            size={48}
            actionBadge={{ icon: Heart, tone: 'like', filled: true }}
          />
          <NativeAvatarStack
            users={DEMO_USERS.slice(0, 1)}
            layout="diagonal"
            size={48}
            actionBadge={{ icon: Repeat2, tone: 'repost' }}
          />
        </Row>

        <NativeText variant="footnoteStrong">Nom + handle 1-ligne + badge vérifié</NativeText>
        <NativeCard variant="outlined" padding="md" style={{ gap: 12 }}>
          <NativeUserHandle user={DEMO_USERS[0]} size="sm" handle="inline" timestamp="2h" />
          <NativeUserHandle user={DEMO_USERS[0]} size="md" handle="below" role="owner" />
          <NativeUserIdentity
            user={DEMO_USERS[2]}
            size="md"
            handle="inline"
            role="media"
            ring="subtle"
          >
            <NativeText variant="caption" tone="secondary">
              Publication vérifiée — badge unique (zéro doublon)
            </NativeText>
          </NativeUserIdentity>
        </NativeCard>

        <NativeText variant="footnoteStrong">Badge vérifié & badges de rôle</NativeText>
        <Row>
          <NativeVerifiedBadge size={18} />
          <NativeRoleBadge role="creator" />
          <NativeRoleBadge role="author" />
          <NativeRoleBadge role="media" />
          <NativeRoleBadge role="owner" />
          <NativeRoleBadge role="admin" />
          <NativeRoleBadge role="editor" />
          <NativeRoleBadge role="writer" />
          <NativeRoleBadge role="coAuthor" />
          <NativeRoleBadge role="viewer" />
        </Row>
      </Section>

      {/* ─── Filtres, Recherche, Onglets sticky & Horodatage ─── */}
      <Section id="navigation" {...sectionTitles.navigation}>
        <NativeText variant="footnoteStrong">NativeFilterChip</NativeText>
        <Row>
          <NativeFilterChip
            label="Tout"
            selected={selectedChip === 'all'}
            onPress={() => onSelectedChipChange('all')}
          />
          <NativeFilterChip
            label="Articles"
            count={14}
            icon={
              <Flame
                size={14}
                color={selectedChip === 'articles' ? palette.primary : palette.textSecondary}
              />
            }
            selected={selectedChip === 'articles'}
            onPress={() => onSelectedChipChange('articles')}
          />
          <NativeFilterChip
            label="Pensées"
            variant="outline"
            selected={selectedChip === 'pensees'}
            onPress={() => onSelectedChipChange('pensees')}
          />
          <NativeFilterChip
            label="Verre"
            variant="glass"
            icon={<Sparkles size={14} color={palette.text} />}
            onPress={() => {}}
          />
          <NativeFilterChip label="Désactivé" disabled onPress={() => {}} />
        </Row>

        <NativeText variant="footnoteStrong">NativeSearchPill (filled & glass)</NativeText>
        <NativeSearchPill
          value={pillSearch}
          onChangeText={onPillSearchChange}
          placeholder="Rechercher articles, pensées, profils…"
          onCancel={() => onPillSearchChange('')}
          clearAccessibilityLabel={t('common.clear', 'Effacer')}
          cancelLabel={t('common.cancel', 'Annuler')}
        />
        <NativeSearchPill
          value="verre liquide"
          onChangeText={() => {}}
          variant="glass"
          focused
          loading
          placeholder="Recherche verre"
          clearAccessibilityLabel={t('common.clear', 'Effacer')}
          cancelLabel={t('common.cancel', 'Annuler')}
        />

        <NativeText variant="footnoteStrong">NativeStickyTabs</NativeText>
        <NativeStickyTabs
          items={[
            { key: 'pensees', label: 'Pensées', badge: 12 },
            { key: 'reponses', label: 'Réponses' },
            { key: 'articles', label: 'Articles', badge: 4 },
            { key: 'saved', label: 'Enregistrés' },
          ]}
          value={stickyTab}
          onChange={onStickyTabChange}
        />

        <NativeText variant="footnoteStrong">NativeTimestamp (tap = date absolue)</NativeText>
        <Row>
          <NativeTimestamp timestamp={DEMO_TIMESTAMP} locale="fr" />
          <NativeTimestamp timestamp={DEMO_TIMESTAMP} dot locale="fr" />
          <NativeTimestamp timestamp={DEMO_TIMESTAMP} dot locale="en" />
        </Row>
      </Section>

      {/* ─── Flux & Éditorial ─── */}
      <Section id="flux" {...sectionTitles.flux}>
        <NativeText variant="footnoteStrong">NativeFeedRow + NativeActionBar</NativeText>
        <View style={[styles.feedBox, { borderColor: palette.border }]}>
          <NativeFeedRow
            avatar={<NativeAvatar user={DEMO_USERS[0]} size="feed" />}
            connectorBottom
            hideDivider
            header={
              <NativeUserHandle user={DEMO_USERS[0]} size="sm" handle="inline" timestamp="2h" />
            }
            footer={
              <NativeActionBar
                replyCount={18}
                repostCount={reposted ? 43 : 42}
                likeCount={liked ? 1241 : 1240}
                liked={liked}
                reposted={reposted}
                bookmarked={bookmarked}
                onReply={() => {}}
                onRepost={onToggleRepost}
                onLike={onToggleLike}
                onBookmark={onToggleBookmark}
                onShare={() => Toast.show('Lien copié dans le presse-papiers', 'success')}
              />
            }
          >
            <NativeText variant="postBody">
              Une pensée bord-à-bord sur fond pur OLED, avec ligne identité unique et barre
              d’actions 100 % Lucide en tabular-nums.
            </NativeText>
          </NativeFeedRow>
          <NativeFeedRow
            avatar={<NativeAvatar user={DEMO_USERS[1]} size="feed" />}
            connectorTop
            header={
              <NativeUserHandle user={DEMO_USERS[1]} size="sm" handle="inline" timestamp="1h" />
            }
          >
            <NativeText variant="postBody">
              Réponse reliée par le connecteur vertical continu (`connectorTop` /
              `connectorBottom`).
            </NativeText>
          </NativeFeedRow>
        </View>

        <NativeText variant="footnoteStrong">
          NativeEditorialCard — `feed`, `hero`, `compact`
        </NativeText>
        <View style={[styles.feedBox, { borderColor: palette.border }]}>
          <NativeEditorialCard
            variant="feed"
            title="L’architecture silencieuse du temps long numérique"
            excerpt="Pourquoi séparer le flux d’idées rapides et la lecture éditoriale sereine change la qualité de l’attention."
            author={DEMO_USERS[0]}
            publication={{ name: 'Média Clair', slug: 'media-clair' }}
            category="Essai"
            readingTimeLabel="6 min"
            publishedAtLabel="3h"
            isPremium
            onPress={() => {}}
            footer={
              <NativeActionBar
                replyCount={9}
                repostCount={24}
                likeCount={312}
                onReply={() => {}}
                onRepost={() => {}}
                onLike={() => {}}
                onBookmark={() => {}}
                onShare={() => {}}
              />
            }
          />
          <NativeEditorialCard
            variant="compact"
            title="Carnet de terrain : typographie serif sur écrans OLED"
            author={DEMO_USERS[2]}
            category="Design"
            readingTimeLabel="4 min"
            publishedAtLabel="1j"
            onPress={() => {}}
          />
        </View>

        <NativeEditorialCard
          variant="hero"
          title="Explorer la pensée lente dans un flux instantané"
          author={DEMO_USERS[0]}
          category="À la une"
          readingTimeLabel="8 min"
          publishedAtLabel="Aujourd’hui"
          isPremium
          onPress={() => {}}
        />
      </Section>

      {/* ─── Liquid Glass, NativeSheet & Adaptateurs ─── */}
      <Section id="verre" {...sectionTitles.verre}>
        <NativeText variant="caption" tone="secondary">
          Palier actif (`resolveGlassRenderMode`) : {renderMode} · `reduceTransparency` :{' '}
          {String(reduceTransparency)} · `concentricRadius(28, 12)` : {concentricRadius(28, 12)} px
        </NativeText>

        <NativeText variant="footnoteStrong">
          NativeGlassGroup + NativeGlassSurface (tiers `hero` / `chrome` / `tonal`)
        </NativeText>
        <NativeGlassGroup spacing={12} style={styles.glassGroupDemo}>
          <NativeGlassSurface
            tier="hero"
            borderRadius={NATIVE_RADII.xl}
            colorScheme={scheme}
            style={styles.glassTierPill}
          >
            <Layers size={16} color={palette.text} strokeWidth={2} />
            <NativeText variant="footnoteStrong">tier=&quot;hero&quot;</NativeText>
          </NativeGlassSurface>
          <NativeGlassSurface
            tier="chrome"
            borderRadius={NATIVE_RADII.xl}
            colorScheme={scheme}
            style={styles.glassTierPill}
          >
            <Bell size={16} color={palette.text} strokeWidth={2} />
            <NativeText variant="footnoteStrong">tier=&quot;chrome&quot;</NativeText>
          </NativeGlassSurface>
          <NativeGlassSurface
            tier="tonal"
            borderRadius={NATIVE_RADII.xl}
            colorScheme={scheme}
            style={styles.glassTierPill}
          >
            <Bookmark size={16} color={palette.text} strokeWidth={2} />
            <NativeText variant="footnoteStrong">tier=&quot;tonal&quot;</NativeText>
          </NativeGlassSurface>
        </NativeGlassGroup>

        <Row>
          <NativeGlassView
            borderRadius={21}
            colorScheme={scheme}
            intensity={NATIVE_GLASS_RECIPE.button.intensity}
            tintColor={resolveGlassTone(scheme === 'dark').tintColor}
            style={styles.glassCircleDemo}
          >
            <Heart size={18} color={palette.text} />
          </NativeGlassView>
          <NativeButton
            label="Ouvrir NativeSheet"
            size="sm"
            variant="secondary"
            onPress={() => onSheetOpenChange(true)}
          />
          <NativeButton
            label="Toast verre haut"
            size="sm"
            variant="outline"
            onPress={() =>
              Toast.show(
                'Capsule Liquid Glass en haut — glissez vers le haut pour fermer',
                'success'
              )
            }
          />
          <NativeButton
            label="Lightbox multi-images"
            size="sm"
            variant="outline"
            icon={<ImageIcon size={15} color={palette.text} />}
            onPress={() => onLightboxOpenChange(true)}
          />
        </Row>

        <NativeText variant="footnoteStrong">
          Adaptateurs natifs (`NativeDropdownMenu` & `NativeDateTimePicker`)
        </NativeText>
        <Row>
          <NativeDropdownMenu
            title="Actions rapides"
            actions={[
              { id: 'copy', title: 'Copier le lien', icon: Copy, sfSymbol: 'link' },
              { id: 'share', title: 'Partager', icon: Share, sfSymbol: 'square.and.arrow.up' },
              {
                id: 'delete',
                title: 'Supprimer',
                icon: Trash2,
                sfSymbol: 'trash',
                destructive: true,
              },
            ]}
            onSelect={(id) => Toast.show(`Action sélectionnée : ${id}`, 'info')}
          >
            <View
              style={[
                styles.menuTrigger,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <Ellipsis size={16} color={palette.text} />
              <NativeText variant="footnoteStrong">Menu natif / popover Web</NativeText>
            </View>
          </NativeDropdownMenu>
        </Row>

        <NativeDateTimePicker
          label="Programmation (NativeDateTimePicker)"
          value={demoDate}
          onChange={onDemoDateChange}
          mode="datetime"
        />

        <NativeSheet
          visible={sheetOpen}
          onClose={() => onSheetOpenChange(false)}
          title="Feuille NativeSheet v2"
          subtitle="Rayons concentriques, surface opaque interne, zéro double verre"
          showCancel
          cancelLabel={t('common.cancel', 'Annuler')}
          closeAccessibilityLabel={t('common.close', 'Fermer')}
          groups={[
            {
              title: 'Actions',
              items: [
                {
                  key: 'copy',
                  label: 'Copier le lien',
                  icon: Copy,
                  onPress: () => {
                    onSheetOpenChange(false);
                    Toast.show('Lien copié', 'success');
                  },
                },
                {
                  key: 'share',
                  label: 'Partager',
                  icon: Share,
                  onPress: () => onSheetOpenChange(false),
                },
              ],
            },
            {
              items: [
                {
                  key: 'delete',
                  label: 'Supprimer',
                  icon: Trash2,
                  destructive: true,
                  onPress: () => onSheetOpenChange(false),
                },
              ],
            },
          ]}
        />

        <Lightbox
          visible={lightboxOpen}
          onClose={() => onLightboxOpenChange(false)}
          images={[
            {
              uri: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200',
              alt: 'Paysage de montagne au lever du jour (1/2)',
            },
            {
              uri: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=1200',
              alt: 'Brume matinale sur la vallée (2/2)',
            },
          ]}
        />
      </Section>

      {/* ─── Typographie ─── */}
      <Section id="typographie" {...sectionTitles.typographie}>
        {TEXT_VARIANTS.map((variant) => (
          <View key={variant} style={styles.typeRow}>
            <NativeText variant="micro" tone="tertiary">
              {variant}
            </NativeText>
            <NativeText variant={variant}>Le temps long de la lecture attentive.</NativeText>
          </View>
        ))}
        <Row>
          <NativeText variant="footnote" tone="secondary">
            secondaire
          </NativeText>
          <NativeText variant="footnote" tone="tertiary">
            tertiaire
          </NativeText>
          <NativeText variant="footnote" tone="brand">
            marque
          </NativeText>
          <NativeText variant="footnote" tone="danger">
            danger
          </NativeText>
          <NativeText variant="footnote" tone="success">
            succès
          </NativeText>
          <NativeText variant="footnote" italic>
            italique
          </NativeText>
        </Row>
      </Section>

      {/* ─── Couleurs ─── */}
      <Section id="couleurs" {...sectionTitles.couleurs}>
        <View style={styles.swatchGrid}>
          {PALETTE_KEYS.map((key) => (
            <View key={key} style={styles.swatchItem}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: palette[key], borderColor: palette.borderStrong },
                ]}
              />
              <NativeText variant="micro" tone="secondary">
                {key}
              </NativeText>
            </View>
          ))}
        </View>
      </Section>

      {/* ─── Boutons ─── */}
      <Section id="boutons" {...sectionTitles.boutons}>
        <NativeText variant="footnoteStrong">NativeButton — variantes × états</NativeText>
        {BUTTON_VARIANTS.map((variant) => (
          <View key={variant} style={styles.buttonGroup}>
            <NativeText variant="micro" tone="tertiary">
              {variant}
            </NativeText>
            <Row>
              <NativeButton label="Normal" variant={variant} size="sm" onPress={() => {}} />
              <NativeButton label="Pressé" variant={variant} size="sm" pressed onPress={() => {}} />
              <NativeButton
                label="Désactivé"
                variant={variant}
                size="sm"
                disabled
                onPress={() => {}}
              />
              <NativeButton
                label="Chargement"
                variant={variant}
                size="sm"
                loading
                onPress={() => {}}
              />
            </Row>
          </View>
        ))}

        <NativeText variant="footnoteStrong">Tailles, formes, icônes</NativeText>
        <Row>
          <NativeButton label="Petit" size="sm" onPress={() => {}} />
          <NativeButton label="Moyen" size="md" onPress={() => {}} />
          <NativeButton label="Grand" size="lg" onPress={() => {}} />
          <NativeButton label="Arrondi" shape="rounded" onPress={() => {}} />
          <NativeButton
            label="Avec icône"
            icon={<Plus size={16} color={palette.onPrimary} />}
            onPress={() => {}}
          />
          <NativeButton
            label="Icône à droite"
            iconRight={<Heart size={16} color={palette.onPrimary} />}
            onPress={() => {}}
          />
        </Row>
        <NativeButton label="Pleine largeur" fullWidth onPress={() => {}} />

        <NativeText variant="footnoteStrong">NativeIconButton — variantes × états</NativeText>
        {ICON_BUTTON_VARIANTS.map((variant) => (
          <Row key={variant}>
            <NativeText variant="micro" tone="tertiary" style={styles.variantLabel}>
              {variant}
            </NativeText>
            <NativeIconButton
              icon={<Heart size={18} color={palette.text} />}
              accessibilityLabel={`${variant} normal`}
              variant={variant}
              onPress={() => {}}
            />
            <NativeIconButton
              icon={<Heart size={18} color={palette.text} />}
              accessibilityLabel={`${variant} pressé`}
              variant={variant}
              pressed
              onPress={() => {}}
            />
            <NativeIconButton
              icon={<Heart size={18} color={palette.text} />}
              accessibilityLabel={`${variant} désactivé`}
              variant={variant}
              disabled
              onPress={() => {}}
            />
            <NativeIconButton
              icon={<Heart size={18} color={palette.text} />}
              accessibilityLabel={`${variant} chargement`}
              variant={variant}
              loading
              onPress={() => {}}
            />
          </Row>
        ))}

        <NativeText variant="footnoteStrong">NativeFAB</NativeText>
        <Row>
          <NativeFAB
            icon={<Plus size={24} color={palette.onPrimary} />}
            accessibilityLabel={t('dev.lab_fab_normal', 'FAB normal')}
            onPress={() => {}}
          />
          <NativeFAB
            icon={<Plus size={24} color={palette.onPrimary} />}
            accessibilityLabel={t('dev.lab_fab_pressed', 'FAB pressé')}
            pressed
            onPress={() => {}}
          />
          <NativeFAB
            icon={<Plus size={24} color={palette.onPrimary} />}
            accessibilityLabel={t('dev.lab_fab_disabled', 'FAB désactivé')}
            disabled
            onPress={() => {}}
          />
          <NativeFAB
            icon={<Plus size={24} color={palette.onPrimary} />}
            accessibilityLabel={t('dev.lab_fab_loading', 'FAB chargement')}
            loading
            onPress={() => {}}
          />
        </Row>
      </Section>

      {/* ─── Champs ─── */}
      <Section id="champs" {...sectionTitles.champs}>
        <NativeTextField
          label="Normal"
          placeholder="Texte de démonstration"
          description="Description d'aide sous le champ"
        />
        <NativeTextField label="Focus" value="Champ focalisé" focused onChangeText={() => {}} />
        <NativeTextField
          label="Erreur"
          value="Valeur invalide"
          error="Message d'erreur explicite"
          onChangeText={() => {}}
        />
        <NativeTextField label="Désactivé" value="Non modifiable" editable={false} />
        <NativeTextField label="Chargement" value="Vérification…" loading />
        <NativeTextField
          label="Multiligne"
          value="Un texte plus long qui occupe plusieurs lignes dans le champ."
          multiline
          numberOfLines={3}
          onChangeText={() => {}}
        />
        <NativeTextField
          label="Avec icône"
          placeholder="Rechercher"
          leftSlot={<Search size={16} color={palette.textSecondary} />}
        />
        <NativeTextField
          label="Avec action"
          value="Valeur"
          rightSlot={<X size={16} color={palette.textSecondary} />}
        />
        <NativeText variant="footnoteStrong">NativeSearchField</NativeText>
        <NativeSearchField
          value={search}
          onChangeText={onSearchChange}
          placeholder="Rechercher"
          icon={<Search size={16} color={palette.textSecondary} />}
          clearAccessibilityLabel={t('common.clear', 'Effacer')}
        />
        <NativeSearchField
          value={search}
          onChangeText={() => {}}
          placeholder="Recherche en chargement"
          loading
          icon={<Search size={16} color={palette.textSecondary} />}
        />
      </Section>

      {/* ─── Cartes ─── */}
      <Section id="cartes" {...sectionTitles.cartes}>
        <Row>
          <NativeCard variant="outlined" padding="md" style={styles.cardDemo}>
            <NativeText variant="callout">Outlined</NativeText>
          </NativeCard>
          <NativeCard variant="filled" padding="md" style={styles.cardDemo}>
            <NativeText variant="callout">Filled</NativeText>
          </NativeCard>
          <NativeCard variant="elevated" padding="md" style={styles.cardDemo}>
            <NativeText variant="callout">Elevated</NativeText>
          </NativeCard>
          <NativeCard variant="plain" padding="md" style={styles.cardDemo}>
            <NativeText variant="callout">Plain</NativeText>
          </NativeCard>
        </Row>
        <Row>
          <NativeCard variant="outlined" padding="md" pressed onPress={() => {}}>
            <NativeText variant="callout">Pressée</NativeText>
          </NativeCard>
          <NativeCard variant="outlined" padding="md" disabled onPress={() => {}}>
            <NativeText variant="callout">Désactivée</NativeText>
          </NativeCard>
        </Row>
        <NativeDivider />
        <NativeDivider inset={24} />
      </Section>

      {/* ─── Listes ─── */}
      <Section id="listes" {...sectionTitles.listes}>
        <NativeListSection title="Section de liste" footnote="Note de section NativeFootnote">
          <NativeListRow
            label="Ligne avec chevron"
            description="Appuyable, description secondaire"
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeListRow
            label="Ligne pressée"
            description="État pressé"
            pressed
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeListRow
            label="Ligne désactivée"
            description="Non interactive"
            disabled
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeListRow
            label="Ligne en chargement"
            description="Indicateur à droite"
            loading
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeListRow
            label="Ligne destructive"
            description="Action sensible"
            destructive
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeListRow
            label="Ligne sélectionnée"
            description="Sélection courante"
            selected
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeListRow
            label="Avec avatar"
            description="@qoe"
            leading={
              <NativeAvatar user={{ name: 'Qoe', username: 'qoe' }} size="sm" showCertified />
            }
            onPress={() => {}}
          />
        </NativeListSection>

        <NativeListSection title="Contrôles de liste">
          <NativeToggleRow
            label="Toggle activé"
            description="État initial"
            value={toggleA}
            onValueChange={onToggleA}
          />
          <NativeListSeparator />
          <NativeToggleRow
            label="Toggle désactivé"
            description="Non modifiable"
            value={toggleB}
            onValueChange={onToggleB}
            disabled
          />
          <NativeListSeparator />
          <NativeSelectRow label="Sélecteur" valueLabel="Français" onPress={() => {}} />
          <NativeListSeparator />
          <NativeSelectRow
            label="Sélecteur pressé"
            valueLabel="Anglais"
            pressed
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeActionRow label="Action normale" onPress={() => {}} />
          <NativeListSeparator />
          <NativeActionRow label="Action destructive" destructive onPress={() => {}} />
          <NativeListSeparator />
          <NativeActionRow
            label="Action en chargement"
            busy
            busyLabel="Enregistrement…"
            onPress={() => {}}
          />
          <NativeListSeparator />
          <NativeActionRow label="Action désactivée" disabled onPress={() => {}} />
        </NativeListSection>
        <NativeFootnote>Note autonome NativeFootnote.</NativeFootnote>
      </Section>

      {/* ─── Onglets segmentés ─── */}
      <Section id="onglets" {...sectionTitles.onglets}>
        <NativeSegmentedControl
          options={[
            { key: 'un', label: 'Un' },
            { key: 'deux', label: 'Deux' },
            { key: 'trois', label: 'Désactivé', disabled: true },
          ]}
          value={segment}
          onChange={onSegmentChange}
        />
        <NativeSegmentedControl
          options={[
            { key: 'un', label: 'Un' },
            { key: 'deux', label: 'Deux' },
          ]}
          value={segment}
          pressedKey="deux"
          onChange={onSegmentChange}
        />
        <NativeSegmentedControl
          options={[
            { key: 'un', label: 'Un' },
            { key: 'deux', label: 'Deux' },
          ]}
          value="un"
          disabled
          onChange={() => {}}
        />
        <NativeSegmentedControl
          variant="underline"
          options={[
            { key: 'un', label: 'Onglet 1' },
            { key: 'deux', label: 'Onglet 2' },
            { key: 'trois', label: 'Onglet 3' },
          ]}
          value={underlineSegment}
          onChange={onUnderlineSegmentChange}
        />
      </Section>

      {/* ─── États & retours ─── */}
      <Section id="retours" {...sectionTitles.retours}>
        <NativeText variant="footnoteStrong">NativeBadge — tons & tailles</NativeText>
        <Row>
          {BADGE_TONES.map((tone) => (
            <NativeBadge key={tone} label={tone} tone={tone} size="sm" />
          ))}
        </Row>
        <Row>
          {BADGE_TONES.map((tone) => (
            <NativeBadge key={`md-${tone}`} label={tone} tone={tone} size="md" />
          ))}
        </Row>

        <NativeText variant="footnoteStrong">Badges spécialisés mobile</NativeText>
        <Row>
          <Badge label="Marque" tone="brand" />
          <UnreadDot />
          <NativeUnreadDot />
          <CertifiedBadge size={18} />
          <MediaBadge />
          <NativeAvatar user={DEMO_USERS[0]} size="md" showCertified />
        </Row>

        <NativeText variant="footnoteStrong">Chargement</NativeText>
        <Row>
          <NativeSpinner />
          <NativeSpinner size="large" />
          <NativeLoadingState label="Chargement…" style={styles.loadingBox} />
          <NativeLoadingState inline label="Chargement inline" />
        </Row>

        <NativeText variant="footnoteStrong">Messages</NativeText>
        <NativeInlineMessage message="Message d'information" tone="info" />
        <NativeInlineMessage message="Message de succès" tone="success" />
        <NativeInlineMessage message="Message d'erreur" tone="danger" />
        <NativeErrorBanner
          message="Bannière d'erreur avec action"
          onRetry={() => {}}
          retryLabel="Réessayer"
        />
        <NativeErrorBanner message="Erreur inline" variant="inline" />
        <NativeErrorState
          message="État d'erreur pleine page"
          onRetry={() => {}}
          retryLabel="Réessayer"
        />
        <ErrorMessage message="Erreur (adaptateur mobile)" onPressTryAgain={() => {}} />

        <NativeText variant="footnoteStrong">Toasts</NativeText>
        <Row>
          <NativeToast content="Toast info" kind="info" />
          <NativeToast content="Toast succès" kind="success" />
          <NativeToast content="Toast alerte" kind="warning" />
          <NativeToast content="Toast erreur" kind="error" />
        </Row>

        <NativeText variant="footnoteStrong">États vides</NativeText>
        <NativeEmptyState
          message="État vide partagé"
          action={{ label: 'Action', onPress: () => {}, variant: 'outline' }}
        />
        <NativeEmptyState compact message="État vide compact" />
        <EmptyState message="État vide (adaptateur 100 % Lucide)" />
      </Section>

      {/* ─── Squelettes ─── */}
      <Section id="squelettes" {...sectionTitles.squelettes}>
        <Row>
          <NativeSkeleton width={120} height={16} />
          <SkeletonText width={140} />
          <SkeletonCircle size={44} />
          <SkeletonPill size={20} />
        </Row>
        <PostLoadingPlaceholder />
        <PostFeedLoadingPlaceholder count={2} />
      </Section>

      {/* ─── Conteneurs ─── */}
      <Section id="conteneurs" {...sectionTitles.conteneurs}>
        <NativePageHeader
          title="NativePageHeader"
          subtitle="Titre et sous-titre d'écran"
          right={<NativeBadge label="v2" tone="neutral" />}
        />
        <NativeScreen padded edges={[]} style={styles.screenPreview}>
          <NativeText variant="body">NativeScreen — conteneur protégé par SafeArea.</NativeText>
        </NativeScreen>
        <NativeText variant="caption" tone="secondary">
          Espacements : {Object.values(NATIVE_SPACING).join(' · ')}
        </NativeText>
        <NativeText variant="caption" tone="secondary">
          Rayons : {Object.values(NATIVE_RADII).join(' · ')}
        </NativeText>
        <NativeText variant="caption" tone="secondary">
          Tailles tactiles : {Object.values(NATIVE_TOUCH).join(' · ')}
        </NativeText>
        <Row>
          <FAB onPress={() => {}} />
        </Row>
      </Section>

      {/* ─── Signature ─── */}
      <Section id="signature" {...sectionTitles.signature}>
        <NativeText variant="caption" tone="secondary">
          Conservés dans apps/mobile (hors couche générique) :
        </NativeText>
        <NativeCard variant="outlined" padding="md" style={styles.signatureCard}>
          {UI_LAB_SIGNATURE_COMPONENTS.map((name) => (
            <NativeText key={name} variant="callout">
              {name}
            </NativeText>
          ))}
        </NativeCard>
        <NativeText variant="caption" tone="secondary">
          Sections du labo : {UI_LAB_SECTIONS.join(', ')}
        </NativeText>
      </Section>
    </NativeScreen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: NATIVE_SPACING.xxl,
    gap: NATIVE_SPACING.lg,
  },
  section: {
    gap: NATIVE_SPACING.sm,
  },
  sectionHeader: {
    gap: 2,
  },
  stateList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: NATIVE_SPACING.sm,
  },
  surfacePreview: {
    padding: NATIVE_SPACING.md,
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    gap: NATIVE_SPACING.sm,
  },
  avatarCell: {
    alignItems: 'center',
    gap: 4,
  },
  feedBox: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  glassGroupDemo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  glassTierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  menuTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: NATIVE_RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  typeRow: {
    gap: 2,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
  },
  swatchItem: {
    width: 104,
    gap: 4,
  },
  swatch: {
    height: 40,
    borderRadius: NATIVE_RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  buttonGroup: {
    gap: 6,
  },
  variantLabel: {
    width: 76,
  },
  cardDemo: {
    minWidth: 120,
  },
  loadingBox: {
    flex: 0,
    padding: NATIVE_SPACING.sm,
  },
  screenPreview: {
    height: 80,
    borderWidth: 1,
  },
  signatureCard: {
    gap: 4,
  },
  glassCircleDemo: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
