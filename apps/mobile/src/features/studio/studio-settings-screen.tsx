// =====================================================================
// ⚙️ StudioSettingsScreen — réglages de la publication (mobile)
// =====================================================================
// GET/PATCH /v1/settings/publisher?publisherId= : profil, thème avancé, SEO,
// sous-domaine, domaine personnalisé, navigation (liens + pages + catégories
// via siteOptions) et réseaux sociaux. Le domaine personnalisé est éditable
// pour un média comme pour un profil personnel (CNAME cname.qoe.fi).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';

import { StudioScreenShell } from './studio-shell';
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
  NativeText,
  NativeTextField,
  NativeToggleRow,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';

import {
  formFromSettings,
  type NavLinkDraft,
  type SettingsForm,
  type SocialLinkDraft,
  type SubdomainCheckState,
  type ThemePicker,
} from './settings/settings-helpers';
import {
  SettingsDomainSection,
  SettingsNavigationSection,
  SettingsSocialSection,
} from './settings/settings-sections';
import { styles } from './settings/settings-styles';
import { SettingsThemePickerSheet, SettingsThemeSection } from './settings/settings-theme-section';

function StudioShell({ children }: { children: ReactNode }) {
  return (
    <StudioScreenShell
      title={t('studio.settings_title', 'Réglages')}
      subtitle={t('studio.settings_subtitle', 'Publication')}
    >
      {children}
    </StudioScreenShell>
  );
}

function SettingsContent({ publisherId }: { publisherId: string }) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [navigation, setNavigation] = useState<NavLinkDraft[]>([]);
  const [socialLinks, setSocialLinks] = useState<SocialLinkDraft[]>([]);
  const [siteOptions, setSiteOptions] = useState<Record<string, unknown>>({});
  const [subdomain, setSubdomain] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [subdomainCheck, setSubdomainCheck] = useState<SubdomainCheckState>({ state: 'idle' });
  const [themePicker, setThemePicker] = useState<ThemePicker>(null);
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
      const data = settingsQuery.data;
      setForm(formFromSettings(data));
      setNavigation(
        (data.navigation ?? []).map((item) => ({
          label: item.label ?? '',
          url: item.url ?? '',
        }))
      );
      setSocialLinks(
        (data.socialLinks ?? []).map((item) => ({
          platform: item.platform ?? '',
          url: item.url ?? '',
        }))
      );
      setSiteOptions(
        data.siteOptions && typeof data.siteOptions === 'object' ? { ...data.siteOptions } : {}
      );
      setSubdomain(data.subdomain ?? '');
      setCustomDomain(data.customDomain ?? '');
    }
  }, [settingsQuery.data]);

  const savedSubdomain = settingsQuery.data?.subdomain ?? '';
  useEffect(() => {
    const candidate = subdomain.trim().toLowerCase();
    if (!candidate || candidate === savedSubdomain.trim().toLowerCase()) {
      setSubdomainCheck({ state: 'idle' });
      return;
    }
    let cancelled = false;
    setSubdomainCheck({ state: 'checking' });
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await apiClient.checkSubdomain(candidate);
          if (cancelled) return;
          if (!res.ok) {
            setSubdomainCheck({ state: 'unavailable', reason: res.error });
            return;
          }
          setSubdomainCheck(
            res.data.available
              ? { state: 'available' }
              : { state: 'unavailable', reason: res.data.reason }
          );
        } catch (err) {
          if (!cancelled) {
            setSubdomainCheck({
              state: 'unavailable',
              reason: err instanceof Error ? err.message : undefined,
            });
          }
        }
      })();
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [subdomain, savedSubdomain]);

  const update = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setMessage(null);
  };

  const updateSiteOption = (key: string, value: unknown) => {
    setSiteOptions((current) => ({ ...current, [key]: value }));
    setMessage(null);
  };

  const categories = settingsQuery.data?.categories ?? [];
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const hiddenNavCategoryIds = Array.isArray(siteOptions.hiddenNavCategoryIds)
    ? siteOptions.hiddenNavCategoryIds.filter((id): id is string => typeof id === 'string')
    : [];

  const isCategoryHidden = (categoryId: string): boolean => {
    let current = categoryById.get(categoryId);
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (hiddenNavCategoryIds.includes(current.id)) return true;
      current = current.parentId ? categoryById.get(current.parentId) : undefined;
    }
    return false;
  };

  const collectCategoryBranch = (categoryId: string): Set<string> => {
    const ids = new Set<string>([categoryId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const category of categories) {
        if (category.parentId && ids.has(category.parentId) && !ids.has(category.id)) {
          ids.add(category.id);
          changed = true;
        }
      }
    }
    return ids;
  };

  const toggleCategoryHidden = (categoryId: string) => {
    const hidden = new Set(hiddenNavCategoryIds);
    const branch = collectCategoryBranch(categoryId);
    if (isCategoryHidden(categoryId)) {
      for (const id of branch) hidden.delete(id);
      let parentId = categoryById.get(categoryId)?.parentId ?? null;
      while (parentId) {
        hidden.delete(parentId);
        parentId = categoryById.get(parentId)?.parentId ?? null;
      }
    } else {
      for (const id of branch) hidden.add(id);
    }
    updateSiteOption('hiddenNavCategoryIds', Array.from(hidden));
  };

  const updateNavLink = (index: number, key: keyof NavLinkDraft, value: string) => {
    setNavigation((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: value } : item))
    );
    setMessage(null);
  };

  const addNavLink = () => {
    if (navigation.length >= 20) {
      setMessage({
        tone: 'danger',
        text: t('studio.settings_nav_limit', '20 liens de navigation au maximum.'),
      });
      return;
    }
    setNavigation((current) => [...current, { label: '', url: '' }]);
    setMessage(null);
  };

  const removeNavLink = (index: number) => {
    setNavigation((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setMessage(null);
  };

  const moveNavLink = (index: number, direction: -1 | 1) => {
    setNavigation((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setMessage(null);
  };

  const updateSocialLink = (index: number, value: string) => {
    setSocialLinks((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, url: value } : item))
    );
    setMessage(null);
  };

  const addSocialLink = (platform: string) => {
    if (socialLinks.length >= 20) {
      setMessage({
        tone: 'danger',
        text: t('studio.settings_social_limit', '20 réseaux sociaux au maximum.'),
      });
      return;
    }
    setSocialLinks((current) => [...current, { platform, url: '' }]);
    setMessage(null);
  };

  const removeSocialLink = (index: number) => {
    setSocialLinks((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setMessage(null);
  };

  const save = async () => {
    if (!form || saving || !settingsQuery.data) return;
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

    const trimmedAccent = form.accentColor.trim();
    if (trimmedAccent && !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmedAccent)) {
      setMessage({
        tone: 'danger',
        text: t(
          'studio.settings_accent_invalid',
          'Couleur d’accent invalide : utilisez #RRGGBB (ou #RGB / #RRGGBBAA).'
        ),
      });
      return;
    }
    const trimmedHeaderImage = form.headerImageUrl.trim();
    if (trimmedHeaderImage && !/^https?:\/\//i.test(trimmedHeaderImage)) {
      setMessage({
        tone: 'danger',
        text: t(
          'studio.settings_header_image_invalid',
          'L’image d’en-tête doit être une URL http(s)://.'
        ),
      });
      return;
    }

    const trimmedSubdomain = subdomain.trim().toLowerCase();
    if (trimmedSubdomain && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(trimmedSubdomain)) {
      setMessage({
        tone: 'danger',
        text: t(
          'studio.settings_subdomain_invalid',
          'Sous-domaine invalide : lettres minuscules, chiffres et tirets uniquement.'
        ),
      });
      return;
    }
    if (subdomainCheck.state === 'unavailable') {
      setMessage({
        tone: 'danger',
        text:
          subdomainCheck.reason ||
          t('studio.settings_subdomain_unavailable', 'Sous-domaine indisponible.'),
      });
      return;
    }

    const trimmedCustomDomain = customDomain.trim().toLowerCase().replace(/\.$/, '');
    if (
      trimmedCustomDomain &&
      (trimmedCustomDomain.length > 253 ||
        !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(
          trimmedCustomDomain
        ))
    ) {
      setMessage({
        tone: 'danger',
        text: t('studio.settings_custom_domain_invalid', 'Nom de domaine invalide.'),
      });
      return;
    }

    const normalizedNav = navigation.map((item) => ({
      label: item.label.trim(),
      url: item.url.trim(),
    }));
    for (const item of normalizedNav) {
      if (!item.label) {
        setMessage({
          tone: 'danger',
          text: t(
            'studio.settings_nav_label_required',
            'Chaque lien de navigation doit avoir un libellé.'
          ),
        });
        return;
      }
      if (!item.url || (!/^https?:\/\//i.test(item.url) && !item.url.startsWith('/'))) {
        setMessage({
          tone: 'danger',
          text: t(
            'studio.settings_nav_url_invalid',
            'Les URL de navigation doivent commencer par / ou http(s)://.'
          ),
        });
        return;
      }
    }

    const normalizedSocial = socialLinks.map((item) => ({
      platform: item.platform.trim(),
      url: item.url.trim(),
    }));
    for (const item of normalizedSocial) {
      if (!/^https?:\/\//i.test(item.url)) {
        setMessage({
          tone: 'danger',
          text: t(
            'studio.settings_social_url_invalid',
            'Chaque réseau social doit avoir une URL http(s)://.'
          ),
        });
        return;
      }
    }

    const saved = settingsQuery.data;
    const savedNav = (saved.navigation ?? []).map((item) => ({
      label: item.label ?? '',
      url: item.url ?? '',
    }));
    const savedSocial = (saved.socialLinks ?? []).map((item) => ({
      platform: item.platform ?? '',
      url: item.url ?? '',
    }));
    const profile: Record<string, unknown> = {
      name: form.name.trim(),
      heroText: form.heroText.trim(),
      seoTitle: form.seoTitle.trim(),
      seoDescription: form.seoDescription.trim(),
      footerText: form.footerText.trim(),
      allowIndexing: form.allowIndexing,
      supportUrl: trimmedSupport || null,
      accentColor: trimmedAccent.toUpperCase() || null,
      headerImageUrl: trimmedHeaderImage || null,
      fontFamily: form.fontFamily.trim() || null,
      layoutStyle: form.layoutStyle.trim() || null,
      themeMode: form.themeMode.trim() || null,
      siteOptions,
    };
    const payload: Parameters<typeof apiClient.updatePublisherSettings>[0] = {
      publisherId,
      profile,
    };
    if (trimmedSubdomain !== (saved.subdomain ?? '').trim().toLowerCase()) {
      payload.subdomain = trimmedSubdomain;
    }
    if (JSON.stringify(normalizedNav) !== JSON.stringify(savedNav)) {
      payload.navigation = normalizedNav;
    }
    if (JSON.stringify(normalizedSocial) !== JSON.stringify(savedSocial)) {
      payload.socialLinks = normalizedSocial;
    }
    const savedCustomDomain = (saved.customDomain ?? '').trim().toLowerCase();
    if (trimmedCustomDomain !== savedCustomDomain) {
      payload.customDomain = trimmedCustomDomain || null;
    }

    setSaving(true);
    setMessage(null);
    const res = await apiClient.updatePublisherSettings(payload);
    if (!res.ok) {
      setSaving(false);
      setMessage({ tone: 'danger', text: res.error });
      Toast.show(res.error, 'error');
      return;
    }
    const latest = res.data;

    setSaving(false);
    setForm(formFromSettings(latest));
    setNavigation(
      (latest.navigation ?? normalizedNav).map((item) => ({
        label: item.label ?? '',
        url: item.url ?? '',
      }))
    );
    setSocialLinks(
      (latest.socialLinks ?? normalizedSocial).map((item) => ({
        platform: item.platform ?? '',
        url: item.url ?? '',
      }))
    );
    setSiteOptions(
      latest.siteOptions && typeof latest.siteOptions === 'object' ? { ...latest.siteOptions } : {}
    );
    setSubdomain(latest.subdomain ?? '');
    setCustomDomain(latest.customDomain ?? '');
    setMessage({
      tone: 'success',
      text: t('studio.settings_saved', 'Réglages enregistrés.'),
    });
    Toast.show(t('studio.settings_saved', 'Réglages enregistrés.'), 'success');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'settings', publisherId] }),
      queryClient.invalidateQueries({ queryKey: ['studio', 'workspaces'] }),
    ]);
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
  const showHomeInNav = siteOptions.showHomeInNav !== false;
  const showAboutInNav = siteOptions.showAboutInNav !== false;
  const showThoughtsInNav = siteOptions.showThoughtsInNav !== false;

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
      </NativeCard>

      <SettingsThemeSection
        form={form}
        saving={saving}
        onUpdate={update}
        onOpenPicker={setThemePicker}
      />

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

      <SettingsNavigationSection
        saving={saving}
        showHomeInNav={showHomeInNav}
        showThoughtsInNav={showThoughtsInNav}
        showAboutInNav={showAboutInNav}
        categories={categories}
        categoryById={categoryById}
        navigation={navigation}
        isCategoryHidden={isCategoryHidden}
        onUpdateSiteOption={updateSiteOption}
        onToggleCategoryHidden={toggleCategoryHidden}
        onMoveNavLink={moveNavLink}
        onRemoveNavLink={removeNavLink}
        onUpdateNavLink={updateNavLink}
        onAddNavLink={addNavLink}
      />

      <SettingsSocialSection
        saving={saving}
        socialLinks={socialLinks}
        onRemoveSocialLink={removeSocialLink}
        onUpdateSocialLink={updateSocialLink}
        onAddSocialLink={addSocialLink}
      />

      <SettingsDomainSection
        saving={saving}
        subdomain={subdomain}
        customDomain={customDomain}
        subdomainCheck={subdomainCheck}
        onChangeSubdomain={(value) => {
          setSubdomain(value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
          setMessage(null);
        }}
        onChangeCustomDomain={(value) => {
          setCustomDomain(value.toLowerCase().replace(/\s+/g, ''));
          setMessage(null);
        }}
      />

      {message ? <NativeInlineMessage message={message.text} tone={message.tone} /> : null}

      <NativeButton
        label={t('studio.settings_save', 'Enregistrer les réglages')}
        onPress={() => void save()}
        loading={saving}
        fullWidth
      />

      <NativeListSection title={t('studio.settings_advanced_title', 'Administration & avancé')}>
        {settings.type === 'MEDIA' ? (
          <>
            <NativeListRow
              label={t('studio.team_title', 'Équipe & accès')}
              description={t('studio.team_desc_short', 'Membres, invitations et historique')}
              right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
              onPress={() => router.push('/studio/media-admin' as Href)}
            />
            <NativeListSeparator />
          </>
        ) : null}
        <NativeListRow
          label={t('studio.developer_title', 'Développeur')}
          description={t('studio.developer_desc_short', 'Clés API, webhooks et OAuth')}
          right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
          onPress={() =>
            router.push(
              (settings.type === 'MEDIA'
                ? '/studio/media-admin?tab=api-keys'
                : '/studio/developer') as Href
            )
          }
        />
        <NativeListSeparator />
        <NativeListRow
          label={t('studio.shortcut_media_create', 'Créer un média')}
          description={t('studio.media_create_desc_short', 'Lancer une publication collaborative')}
          right={<ChevronRight size={17} color={palette.textTertiary} strokeWidth={2} />}
          onPress={() => router.push('/studio/media-create' as Href)}
        />
      </NativeListSection>

      <NativeButton
        label={t('studio.settings_personal', 'Réglages du compte personnel')}
        variant="outline"
        onPress={() => router.push('/settings' as Href)}
        fullWidth
      />

      <NativeInlineMessage
        message={t(
          'studio.settings_footnote',
          'Les réglages du site (thème avancé, domaine, navigation et réseaux) sont enregistrés ici et s’appliquent au site public.'
        )}
      />
      <SettingsThemePickerSheet
        themePicker={themePicker}
        onClose={() => setThemePicker(null)}
        onSelect={update}
      />
    </>
  );
}

export function StudioSettingsScreen() {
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
