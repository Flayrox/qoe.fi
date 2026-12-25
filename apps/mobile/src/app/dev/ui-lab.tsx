// =====================================================================
// 🧪 /dev/ui-lab — Laboratoire UI mobile (dev uniquement)
// =====================================================================
// Montre tous les composants de `@qoe/ui/native` dans leurs variantes et
// tous leurs états : normal, pressé, désactivé, erreur, chargement,
// clair/sombre, contraste renforcé et tailles de texte. Règle : tout
// nouveau composant mobile passe par la couche partagée ET par ce labo.
// =====================================================================

import { router } from 'expo-router';
import { Heart, Plus, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Avatar,
  Badge,
  CertifiedBadge,
  EmptyState,
  ErrorMessage,
  FAB,
  MediaBadge,
  NativeAccentProvider,
  NativeActionRow,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeRoleBadge,
  NativeCard,
  NativeDivider,
  NativeEmptyState,
  NativeErrorBanner,
  NativeErrorState,
  NativeFAB,
  NativeFootnote,
  NativeGlassSurface,
  NativeGlassView,
  NativeIconButton,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativePageHeader,
  NativeScreen,
  NativeSearchField,
  NativeSegmentedControl,
  NativeSelectRow,
  NativeSkeleton,
  NativeSpinner,
  NativeText,
  NativeTextField,
  NativeToast,
  NativeToggleRow,
  NativeUIProvider,
  NativeUnreadDot,
  NativeUserHandle,
  NativeUserIdentity,
  NativeVerifiedBadge,
  PostFeedLoadingPlaceholder,
  UnreadDot,
  PostLoadingPlaceholder,
  SkeletonCircle,
  SkeletonPill,
  SkeletonText,
  NATIVE_GLASS_RECIPE,
  NATIVE_RADII,
  NATIVE_SPACING,
  NATIVE_TEXT_VARIANTS,
  NATIVE_TOUCH,
  resolveGlassTone,
  useNativeTheme,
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
  'backgroundElement',
  'backgroundSelected',
  'text',
  'textSecondary',
  'textTertiary',
  'primary',
  'primaryPressed',
  'onPrimary',
  'destructive',
  'success',
  'warning',
  'info',
  'border',
  'borderStrong',
  'input',
  'skeleton',
] as const;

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
  const [mode, setMode] = useState<LabMode>('light');
  const [fontScale, setFontScale] = useState<number>(1);
  const [highContrast, setHighContrast] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [search, setSearch] = useState('lecture');
  const [toggleA, setToggleA] = useState(true);
  const [toggleB, setToggleB] = useState(false);
  const [segment, setSegment] = useState('un');
  const [underlineSegment, setUnderlineSegment] = useState('deux');
  const activeSection = 'controles';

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
        toggleA={toggleA}
        onToggleA={setToggleA}
        toggleB={toggleB}
        onToggleB={setToggleB}
        segment={segment}
        onSegmentChange={setSegment}
        underlineSegment={underlineSegment}
        onUnderlineSegmentChange={setUnderlineSegment}
        activeSection={activeSection}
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
  toggleA,
  onToggleA,
  toggleB,
  onToggleB,
  segment,
  onSegmentChange,
  underlineSegment,
  onUnderlineSegmentChange,
  activeSection,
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
  toggleA: boolean;
  onToggleA: (next: boolean) => void;
  toggleB: boolean;
  onToggleB: (next: boolean) => void;
  segment: string;
  onSegmentChange: (next: string) => void;
  underlineSegment: string;
  onUnderlineSegmentChange: (next: string) => void;
  activeSection: string;
}) {
  const { palette, scheme } = useNativeTheme();
  const sectionTitles: Record<string, { title: string; description?: string }> = {
    controles: {
      title: 'Contrôles du labo',
      description: 'Clair/sombre, contraste renforcé, animations réduites, tailles de texte.',
    },
    typographie: { title: 'Typographie', description: 'Toutes les variantes NativeText.' },
    couleurs: { title: 'Couleurs', description: 'Jetons de la palette native.' },
    boutons: {
      title: 'Boutons',
      description: 'Variantes × états (normal, pressé, désactivé, chargement).',
    },
    champs: {
      title: 'Champs',
      description: 'Normal, focus, erreur, désactivé, chargement, multiligne.',
    },
    cartes: { title: 'Cartes', description: 'Variantes, pressée, désactivée.' },
    listes: { title: 'Listes', description: 'Lignes, toggles, sélecteurs, actions, séparateurs.' },
    onglets: { title: 'Onglets segmentés', description: 'Pill, underline, pressé, désactivé.' },
    retours: {
      title: 'États & retours',
      description: 'Badges, avatars, vide, erreur, chargement, messages, toast.',
    },
    squelettes: { title: 'Squelettes de chargement' },
    conteneurs: { title: 'Conteneurs & en-têtes' },
    identite: {
      title: 'Identité unifiée',
      description: 'Nom + handle, badge vérifié, rôles, avatars et contexte studio.',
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
        subtitle={t('dev.lab_subtitle', 'Composants mobiles partagés — dev uniquement')}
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

      <Section {...sectionTitles.controles}>
        <NativeText variant="footnoteStrong">Thème</NativeText>
        <NativeSegmentedControl
          options={[
            { key: 'light', label: 'Clair' },
            { key: 'dark', label: 'Sombre' },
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
          label="Contraste renforcé"
          value={highContrast}
          onValueChange={onHighContrastChange}
        />
        <NativeToggleRow
          label="Réduire les animations"
          value={reduceMotion}
          onValueChange={onReduceMotionChange}
        />
        <NativeText variant="caption" tone="secondary">
          Section active : {activeSection}
        </NativeText>
      </Section>

      <Section {...sectionTitles.typographie}>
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

      <Section {...sectionTitles.couleurs}>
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

      <Section {...sectionTitles.boutons}>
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

      <Section {...sectionTitles.champs}>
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
          value=""
          onChangeText={() => {}}
          placeholder="Recherche vide"
          icon={<Search size={16} color={palette.textSecondary} />}
        />
        <NativeSearchField
          value={search}
          onChangeText={() => {}}
          placeholder="Recherche en chargement"
          loading
          icon={<Search size={16} color={palette.textSecondary} />}
        />
        <NativeSearchField
          value={search}
          onChangeText={() => {}}
          placeholder="Recherche désactivée"
          editable={false}
          icon={<Search size={16} color={palette.textSecondary} />}
        />
      </Section>

      <Section {...sectionTitles.cartes}>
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

      <Section {...sectionTitles.listes}>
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
          <NativeListRow
            label="Sélecteur désactivé"
            description="Indisponible"
            disabled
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

      <Section {...sectionTitles.onglets}>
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
        <NativeSegmentedControl
          variant="underline"
          options={[
            { key: 'un', label: 'Pressé' },
            { key: 'deux', label: 'Normal' },
          ]}
          value="un"
          pressedKey="un"
          onChange={() => {}}
        />
      </Section>

      <Section {...sectionTitles.retours}>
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
        </Row>

        <NativeText variant="footnoteStrong">NativeAvatar & Avatar</NativeText>
        <Row>
          <NativeAvatar user={{ name: 'Camille', username: 'camille' }} size="xs" />
          <NativeAvatar user={{ name: 'Camille', username: 'camille' }} size="sm" showCertified />
          <NativeAvatar user={{ name: 'Camille', username: 'camille' }} size="md" />
          <NativeAvatar user={{ name: 'Camille', username: 'camille' }} size="lg" />
          <NativeAvatar user={{ name: 'Camille', username: 'camille' }} size="xl" />
          <NativeAvatar
            user={{ name: 'Qoe Média', username: 'qoe-media' }}
            type="MEDIA"
            size="md"
            shape="squircle"
          />
          <Avatar user={{ name: 'Camille', username: 'camille' }} size="md" showCertified />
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
        <ErrorMessage message="Erreur (adaptateur historique)" onPressTryAgain={() => {}} />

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
        <EmptyState message="État vide (adaptateur historique)" />
      </Section>

      <Section {...sectionTitles.squelettes}>
        <Row>
          <NativeSkeleton width={120} height={16} />
          <SkeletonText width={140} />
          <SkeletonCircle size={44} />
          <SkeletonPill size={20} />
        </Row>
        <PostLoadingPlaceholder />
        <PostFeedLoadingPlaceholder count={2} />
      </Section>

      <Section {...sectionTitles.conteneurs}>
        <NativePageHeader
          title="NativePageHeader"
          subtitle="Titre et sous-titre d'écran"
          right={<NativeBadge label="démo" tone="neutral" />}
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

        <NativeText variant="footnoteStrong">
          Verre liquide partagé — même rendu que le LiquidTabBar
        </NativeText>
        <NativeGlassSurface borderRadius={28} colorScheme={scheme} style={styles.glassBarDemo}>
          <NativeText variant="callout">NativeGlassSurface — barre et en-tête</NativeText>
        </NativeGlassSurface>
        <Row>
          <NativeGlassView
            borderRadius={21}
            colorScheme={scheme}
            intensity={NATIVE_GLASS_RECIPE.button.intensity}
            thickness={NATIVE_GLASS_RECIPE.button.thickness}
            edgeReflectionStrength={NATIVE_GLASS_RECIPE.button.edgeReflectionStrength}
            tintColor={resolveGlassTone(scheme === 'dark').tintColor}
            tilt={false}
            style={styles.glassCircleDemo}
          >
            <Heart size={18} color={palette.text} />
          </NativeGlassView>
          <NativeText variant="caption" tone="secondary">
            Intensité {NATIVE_GLASS_RECIPE.bar.intensity} · teinte 40 % · bordure 360° · réfraction
          </NativeText>
        </Row>
      </Section>

      <Section {...sectionTitles.identite}>
        <NativeText variant="footnoteStrong">
          Avatars : image, initiales, anneau, chargement
        </NativeText>
        <Row>
          <NativeAvatar
            user={{ name: 'Camille Martin', username: 'camille' }}
            size="sm"
            ring="subtle"
          />
          <NativeAvatar
            user={{ name: 'Camille Martin', username: 'camille' }}
            size="md"
            ring="accent"
          />
          <NativeAvatar
            user={{ name: 'Média Clair', username: 'media-clair', isCertified: true }}
            type="MEDIA"
            size="md"
            showCertified
          />
          <NativeAvatar user={{ name: 'Camille Martin', username: 'camille' }} size="sm" loading />
        </Row>

        <NativeText variant="footnoteStrong">Nom + handle gris tronqué + badge vérifié</NativeText>
        <NativeCard variant="outlined" padding="md" style={{ gap: 12 }}>
          <NativeUserHandle
            user={{ name: 'Camille Martin', username: 'camille', isCertified: true }}
            size="sm"
            handle="inline"
          />
          <NativeUserHandle
            user={{ name: 'Camille Martin', username: 'camille', isCertified: true }}
            size="md"
            handle="below"
            role="owner"
          />
          <NativeUserIdentity
            user={{
              name: 'Média Clair',
              username: 'media-clair',
              isCertified: true,
              type: 'MEDIA',
            }}
            size="md"
            handle="inline"
            role="media"
            ring="subtle"
          >
            <NativeText variant="caption" tone="secondary">
              Membre du média
            </NativeText>
          </NativeUserIdentity>
        </NativeCard>

        <NativeText variant="footnoteStrong">Badge vérifié & badges de rôle</NativeText>
        <Row>
          <NativeVerifiedBadge size={18} />
          <NativeRoleBadge role="author" />
          <NativeRoleBadge role="media" />
          <NativeRoleBadge role="owner" />
          <NativeRoleBadge role="admin" />
          <NativeRoleBadge role="editor" />
          <NativeRoleBadge role="writer" />
          <NativeRoleBadge role="viewer" />
        </Row>

        <NativeText variant="footnoteStrong">Contexte accent studio (indigo)</NativeText>
        <NativeAccentProvider accent="studio">
          <Row>
            <NativeButton label="Studio" size="sm" />
            <NativeBadge label="Studio" tone="brand" />
            <NativeRoleBadge role="owner" size="md" />
          </Row>
        </NativeAccentProvider>
      </Section>

      <Section {...sectionTitles.signature}>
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
  typeRow: {
    gap: 2,
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: NATIVE_SPACING.sm,
  },
  swatchItem: {
    width: 96,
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
  glassBarDemo: {
    minHeight: 52,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassCircleDemo: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
