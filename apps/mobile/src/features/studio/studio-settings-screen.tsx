// =====================================================================
// ⚙️ StudioSettingsScreen — réglages de la publication (mobile)
// =====================================================================
// GET/PATCH /v1/settings/publisher?publisherId=. N'envoie que des clés
// acceptées par buildProfileFields côté Go (name, heroText, accentColor,
// layoutStyle, logoUrl, headerImageUrl, fontFamily, themeMode, footerText,
// seoTitle, seoDescription, supportUrl, allowIndexing).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  NativeTextField,
  NativeToggleRow,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import type { StudioPublisherSettings } from '@qoe/sdk/mobile';

function StudioShell({ children }: { children: ReactNode }) {
  const { palette } = useNativeTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <CustomSubHeader
        title={t('studio.settings_title', 'Réglages')}
        subtitle={t('studio.settings_subtitle', 'Publication')}
      />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={{ paddingTop: 115, paddingBottom: 64, gap: Spacing.md }}
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {children}
      </NativeScreen>
    </View>
  );
}

interface SettingsForm {
  name: string;
  heroText: string;
  seoTitle: string;
  seoDescription: string;
  footerText: string;
  supportUrl: string;
  accentColor: string;
  allowIndexing: boolean;
}

function formFromSettings(settings: StudioPublisherSettings): SettingsForm {
  return {
    name: settings.name ?? '',
    heroText: settings.heroText ?? '',
    seoTitle: settings.seoTitle ?? '',
    seoDescription: settings.seoDescription ?? '',
    footerText: settings.footerText ?? '',
    supportUrl: settings.supportUrl ?? '',
    accentColor: settings.accentColor ?? '',
    allowIndexing: settings.allowIndexing ?? true,
  };
}

function SettingsContent({ publisherId }: { publisherId: string }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['studio', 'settings', publisherId],
    queryFn: async () => {
      const res = await apiClient.getPublisherSettings(publisherId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setForm(formFromSettings(settingsQuery.data));
    }
  }, [settingsQuery.data]);

  const update = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setMessage(null);
  };

  const save = async () => {
    if (!form || saving) return;
    const trimmedSupport = form.supportUrl.trim();
    if (trimmedSupport && !/^https?:\/\//i.test(trimmedSupport)) {
      setMessage({
        tone: 'danger',
        text: t(
          'studio.settings_support_invalid',
          'Le lien de support doit commencer par http:// ou https://.'
        ),
      });
      return;
    }
    setSaving(true);
    setMessage(null);
    const profile: Record<string, unknown> = {
      name: form.name.trim(),
      heroText: form.heroText.trim(),
      seoTitle: form.seoTitle.trim(),
      seoDescription: form.seoDescription.trim(),
      footerText: form.footerText.trim(),
      allowIndexing: form.allowIndexing,
      supportUrl: trimmedSupport || null,
      accentColor: form.accentColor.trim().toUpperCase() || null,
    };
    const res = await apiClient.updatePublisherSettings({ publisherId, profile });
    setSaving(false);
    if (!res.ok) {
      setMessage({ tone: 'danger', text: res.error });
      Toast.show(res.error, 'error');
      return;
    }
    setForm(formFromSettings(res.data));
    setMessage({
      tone: 'success',
      text: t('studio.settings_saved', 'Réglages enregistrés.'),
    });
    Toast.show(t('studio.settings_saved', 'Réglages enregistrés.'), 'success');
    await queryClient.invalidateQueries({ queryKey: ['studio', 'settings', publisherId] });
  };

  if (settingsQuery.isPending) {
    return <NativeLoadingState label={t('studio.settings_loading', 'Chargement des réglages…')} />;
  }

  if (settingsQuery.isError || !settingsQuery.data) {
    return (
      <NativeErrorState
        message={
          settingsQuery.error instanceof Error
            ? settingsQuery.error.message
            : t('studio.settings_error', 'Impossible de charger les réglages.')
        }
        onRetry={() => void settingsQuery.refetch()}
        retryLabel={t('studio.retry', 'Réessayer')}
      />
    );
  }

  const settings = settingsQuery.data;
  if (!form) {
    return <NativeLoadingState label={t('studio.settings_loading', 'Chargement des réglages…')} />;
  }

  const domain = settings.customDomain || settings.subdomain || settings.slug;

  return (
    <>
      <NativeListSection title={t('studio.settings_identity', 'Identité')}>
        <NativeListRow
          label={t('studio.settings_slug', 'Adresse')}
          description={domain || '—'}
          accessibilityLabel={t('studio.settings_slug', 'Adresse')}
        />
        <NativeListSeparator />
        <NativeListRow
          label={t('studio.settings_type', 'Type de publication')}
          description={settings.type}
          accessibilityLabel={t('studio.settings_type', 'Type de publication')}
        />
        {settings.subscriberCount != null ? (
          <>
            <NativeListSeparator />
            <NativeListRow
              label={t('studio.audience_stat_total', 'Abonnés')}
              description={String(settings.subscriberCount)}
              accessibilityLabel={t('studio.audience_stat_total', 'Abonnés')}
            />
          </>
        ) : null}
      </NativeListSection>

      <NativeCard variant="outlined" padding="md" style={styles.formCard}>
        <NativeText variant="heading">
          {t('studio.settings_profile_title', 'Profil de la publication')}
        </NativeText>
        <NativeTextField
          label={t('studio.settings_name', 'Nom')}
          value={form.name}
          onChangeText={(value) => update('name', value)}
          editable={!saving}
        />
        <NativeTextField
          label={t('studio.settings_hero', 'Texte de présentation (hero)')}
          value={form.heroText}
          onChangeText={(value) => update('heroText', value)}
          placeholder={t(
            'studio.settings_hero_placeholder',
            'Quelques lignes pour présenter la publication'
          )}
          multiline
          editable={!saving}
        />
        <NativeTextField
          label={t('studio.settings_footer', 'Pied de page')}
          value={form.footerText}
          onChangeText={(value) => update('footerText', value)}
          placeholder={t('studio.settings_footer_placeholder', 'Mention de pied de page')}
          multiline
          editable={!saving}
        />
        <NativeTextField
          label={t('studio.settings_support', 'Lien de support')}
          value={form.supportUrl}
          onChangeText={(value) => update('supportUrl', value)}
          placeholder="https://"
          autoCapitalize="none"
          keyboardType="url"
          editable={!saving}
        />
        <NativeTextField
          label={t('studio.settings_accent', 'Couleur d’accent (hex)')}
          value={form.accentColor}
          onChangeText={(value) => update('accentColor', value)}
          placeholder="#208AEF"
          autoCapitalize="characters"
          editable={!saving}
        />
      </NativeCard>

      <NativeCard variant="outlined" padding="md" style={styles.formCard}>
        <NativeText variant="heading">
          {t('studio.settings_seo_title', 'Référencement (SEO)')}
        </NativeText>
        <NativeTextField
          label={t('studio.settings_seo_title_field', 'Titre SEO')}
          value={form.seoTitle}
          onChangeText={(value) => update('seoTitle', value)}
          editable={!saving}
        />
        <NativeTextField
          label={t('studio.settings_seo_description', 'Description SEO')}
          value={form.seoDescription}
          onChangeText={(value) => update('seoDescription', value)}
          multiline
          editable={!saving}
        />
        <NativeToggleRow
          label={t('studio.settings_indexing', 'Autoriser l’indexation')}
          description={t(
            'studio.settings_indexing_desc',
            'Si désactivé, les moteurs de recherche ne doivent pas indexer le site.'
          )}
          value={form.allowIndexing}
          onValueChange={(value) => update('allowIndexing', value)}
          disabled={saving}
        />
      </NativeCard>

      {message ? <NativeInlineMessage message={message.text} tone={message.tone} /> : null}

      <NativeButton
        label={t('studio.settings_save', 'Enregistrer les réglages')}
        onPress={() => void save()}
        loading={saving}
        fullWidth
      />

      <NativeButton
        label={t('studio.settings_personal', 'Réglages du compte personnel')}
        variant="outline"
        onPress={() => router.push('/settings' as Href)}
        fullWidth
      />

      <NativeInlineMessage
        message={t(
          'studio.settings_footnote',
          'Sous-domaine, navigation, réseaux sociaux et thème avancé restent sur le studio web.'
        )}
      />
    </>
  );
}

export function StudioSettingsScreen() {
  const { palette } = useNativeTheme();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioShell>
      {isLoading ? (
        <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
      ) : !publisherId ? (
        <NativeEmptyState
          title={t('studio.no_workspace_title', 'Aucune publication')}
          message={t(
            'studio.no_workspace_message',
            'Ce compte n’est rattaché à aucune publication. Impossible d’ouvrir le studio.'
          )}
          action={{
            label: t('studio.retry', 'Réessayer'),
            onPress: refetch,
            variant: 'secondary',
          }}
        />
      ) : !isCreator ? (
        <NativeEmptyState
          icon={<NativeText color={palette.textSecondary}>◌</NativeText>}
          title={t('studio.restricted_title', 'Espace auteur')}
          message={t(
            'studio.restricted_message',
            'Le studio est réservé aux comptes créateurs et administrateurs.'
          )}
        />
      ) : null}
      {allowed && publisherId ? <SettingsContent publisherId={publisherId} /> : null}
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  formCard: {
    gap: Spacing.sm,
  },
});
