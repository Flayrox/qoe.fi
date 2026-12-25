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
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  ActionSheet,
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
  NativeSelectRow,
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

type ThemePicker = 'font' | 'layout' | 'theme' | null;

const FONT_OPTIONS = [
  { id: 'sans', label: 'Inter (Sans-serif)' },
  { id: 'outfit', label: 'Outfit (Moderne)' },
  { id: 'space-grotesk', label: 'Space Grotesk (Tech)' },
  { id: 'serif', label: 'Playfair Display (Serif)' },
] as const;

const LAYOUT_OPTIONS = [
  { id: 'minimal', labelKey: 'studio.settings_layout_minimal', fallback: 'Minimal' },
  { id: 'magazine', labelKey: 'studio.settings_layout_magazine', fallback: 'Magazine' },
  { id: 'brutalist', labelKey: 'studio.settings_layout_brutalist', fallback: 'Brutaliste' },
] as const;

const THEME_OPTIONS = [
  { id: 'system', labelKey: 'studio.settings_theme_system', fallback: 'Système' },
  { id: 'light', labelKey: 'studio.settings_theme_light', fallback: 'Clair' },
  { id: 'dark', labelKey: 'studio.settings_theme_dark', fallback: 'Sombre' },
] as const;

const ACCENT_SWATCHES = [
  { key: 'studio.settings_color_vermilion', fallback: 'Vermillon', hex: '#EE4B2B' },
  { key: 'studio.settings_color_emerald', fallback: 'Émeraude', hex: '#10B981' },
  { key: 'studio.settings_color_royal', fallback: 'Bleu royal', hex: '#3B82F6' },
  { key: 'studio.settings_color_orchid', fallback: 'Orchidée', hex: '#D946EF' },
  { key: 'studio.settings_color_amber', fallback: 'Ambre', hex: '#F59E0B' },
  { key: 'studio.settings_color_charcoal', fallback: 'Anthracite', hex: '#3F3F46' },
] as const;

const SOCIAL_PLATFORMS = [
  { id: 'twitter', label: 'X (Twitter)' },
  { id: 'github', label: 'GitHub' },
  { id: 'substack', label: 'Substack' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'bluesky', label: 'Bluesky' },
  { id: 'mastodon', label: 'Mastodon' },
  { id: 'threads', label: 'Threads' },
] as const;

function socialPlatformLabel(platform: string): string {
  return SOCIAL_PLATFORMS.find((item) => item.id === platform)?.label ?? platform;
}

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
  headerImageUrl: string;
  fontFamily: string;
  layoutStyle: string;
  themeMode: string;
  allowIndexing: boolean;
}

interface NavLinkDraft {
  label: string;
  url: string;
}

interface SocialLinkDraft {
  platform: string;
  url: string;
}

interface SubdomainCheckState {
  state: 'idle' | 'checking' | 'available' | 'unavailable';
  reason?: string;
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
    headerImageUrl: settings.headerImageUrl ?? '',
    fontFamily: settings.fontFamily ?? '',
    layoutStyle: settings.layoutStyle ?? '',
    themeMode: settings.themeMode ?? '',
    allowIndexing: settings.allowIndexing ?? true,
  };
}

function fontLabel(id: string): string {
  return FONT_OPTIONS.find((option) => option.id === id)?.label ?? id;
}

function layoutLabel(id: string): string {
  if (!id) return t('studio.settings_layout_default', 'Par défaut');
  const option = LAYOUT_OPTIONS.find((item) => item.id === id);
  return option ? t(option.labelKey, option.fallback) : id;
}

function themeLabel(id: string): string {
  if (!id) return t('studio.settings_theme_default', 'Par défaut');
  const option = THEME_OPTIONS.find((item) => item.id === id);
  return option ? t(option.labelKey, option.fallback) : id;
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

      <NativeCard variant="outlined" padding="md" style={styles.formCard}>
        <NativeText variant="heading">
          {t('studio.settings_theme_title', 'Thème avancé du site')}
        </NativeText>
        <NativeTextField
          label={t('studio.settings_accent', 'Couleur d’accent (hex)')}
          description={t(
            'studio.settings_accent_help',
            'Format #RRGGBB, #RGB ou #RRGGBBAA. Vide = couleur par défaut.'
          )}
          value={form.accentColor}
          onChangeText={(value) => update('accentColor', value)}
          placeholder="#208AEF"
          autoCapitalize="characters"
          autoCorrect={false}
          editable={!saving}
        />
        <View style={styles.swatchRow}>
          <View
            accessibilityLabel={t(
              'studio.settings_accent_preview',
              'Aperçu de la couleur d’accent'
            )}
            style={[
              styles.swatchPreview,
              {
                backgroundColor: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(
                  form.accentColor.trim()
                )
                  ? form.accentColor.trim()
                  : palette.backgroundElement,
                borderColor: palette.border,
              },
            ]}
          />
          {ACCENT_SWATCHES.map((swatch) => (
            <NativeButton
              key={swatch.hex}
              label={t(swatch.key, swatch.fallback)}
              accessibilityLabel={t('studio.settings_accent_swatch', 'Couleur {name}', {
                name: t(swatch.key, swatch.fallback),
              })}
              size="sm"
              variant="outline"
              onPress={() => update('accentColor', swatch.hex)}
              disabled={saving}
            />
          ))}
        </View>
        <NativeSelectRow
          label={t('studio.settings_font_family', 'Police')}
          description={t('studio.settings_font_family_help', 'Police utilisée sur le site public.')}
          valueLabel={fontLabel(form.fontFamily || 'sans')}
          onPress={() => setThemePicker('font')}
          disabled={saving}
        />
        <NativeSelectRow
          label={t('studio.settings_layout_style', 'Mise en page')}
          description={t(
            'studio.settings_layout_style_help',
            'Disposition générale des pages du site.'
          )}
          valueLabel={layoutLabel(form.layoutStyle)}
          onPress={() => setThemePicker('layout')}
          disabled={saving}
        />
        <NativeSelectRow
          label={t('studio.settings_theme_mode', 'Mode de thème')}
          description={t(
            'studio.settings_theme_mode_help',
            'Clair, sombre ou selon les préférences du visiteur.'
          )}
          valueLabel={themeLabel(form.themeMode || 'system')}
          onPress={() => setThemePicker('theme')}
          disabled={saving}
        />
        <NativeTextField
          label={t('studio.settings_header_image', 'Image d’en-tête (URL)')}
          description={t(
            'studio.settings_header_image_help',
            'URL http(s) de l’image affichée en haut du site. Vide = aucune image.'
          )}
          value={form.headerImageUrl}
          onChangeText={(value) => update('headerImageUrl', value)}
          placeholder="https://…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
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

      <NativeCard variant="outlined" padding="md" style={styles.formCard}>
        <NativeText variant="heading">
          {t('studio.settings_navigation_title', 'Navigation')}
        </NativeText>
        <NativeToggleRow
          label={t('studio.settings_nav_home', 'Afficher « Accueil » dans le menu')}
          value={showHomeInNav}
          onValueChange={(value) => updateSiteOption('showHomeInNav', value)}
          disabled={saving}
        />
        <NativeToggleRow
          label={t('studio.settings_nav_thoughts', 'Afficher « Pensées » dans le menu')}
          value={showThoughtsInNav}
          onValueChange={(value) => updateSiteOption('showThoughtsInNav', value)}
          disabled={saving}
        />
        <NativeToggleRow
          label={t('studio.settings_nav_about', 'Afficher « À propos » dans le menu')}
          value={showAboutInNav}
          onValueChange={(value) => updateSiteOption('showAboutInNav', value)}
          disabled={saving}
        />
        <NativeText variant="footnote" tone="secondary">
          {t('studio.settings_nav_categories', 'Catégories visibles dans le menu')}
        </NativeText>
        {categories.length === 0 ? (
          <NativeText variant="caption" tone="tertiary">
            {t('studio.settings_nav_categories_empty', 'Aucune catégorie pour cette publication.')}
          </NativeText>
        ) : (
          categories.map((category) => (
            <NativeToggleRow
              key={category.id}
              label={category.name}
              description={
                category.parentId
                  ? t('studio.settings_nav_category_parent', 'Sous-catégorie de {parent}', {
                      parent: categoryById.get(category.parentId)?.name ?? '—',
                    })
                  : undefined
              }
              value={!isCategoryHidden(category.id)}
              onValueChange={() => toggleCategoryHidden(category.id)}
              disabled={saving}
            />
          ))
        )}
        <NativeText variant="footnote" tone="secondary" style={styles.subheading}>
          {t('studio.settings_nav_links', 'Liens personnalisés')}
        </NativeText>
        {navigation.length === 0 ? (
          <NativeText variant="caption" tone="tertiary">
            {t('studio.settings_nav_links_empty', 'Aucun lien personnalisé.')}
          </NativeText>
        ) : (
          navigation.map((item, index) => (
            <View key={`nav-${index}`} style={styles.itemBlock}>
              <View style={styles.itemHeader}>
                <NativeText variant="footnote" tone="secondary">
                  {t('studio.settings_nav_link_index', 'Lien {index}', {
                    index: String(index + 1),
                  })}
                </NativeText>
                <View style={styles.itemActions}>
                  <NativeButton
                    label="↑"
                    accessibilityLabel={t('studio.settings_move_up', 'Monter')}
                    size="sm"
                    variant="ghost"
                    onPress={() => moveNavLink(index, -1)}
                    disabled={saving || index === 0}
                  />
                  <NativeButton
                    label="↓"
                    accessibilityLabel={t('studio.settings_move_down', 'Descendre')}
                    size="sm"
                    variant="ghost"
                    onPress={() => moveNavLink(index, 1)}
                    disabled={saving || index === navigation.length - 1}
                  />
                  <NativeButton
                    label={t('studio.delete', 'Supprimer')}
                    accessibilityLabel={t('studio.settings_remove_link', 'Supprimer le lien')}
                    size="sm"
                    variant="ghost"
                    onPress={() => removeNavLink(index)}
                    disabled={saving}
                  />
                </View>
              </View>
              <NativeTextField
                label={t('studio.settings_nav_label', 'Libellé')}
                value={item.label}
                onChangeText={(value) => updateNavLink(index, 'label', value)}
                placeholder={t('studio.settings_nav_label_placeholder', 'Mon lien')}
                maxLength={80}
                editable={!saving}
              />
              <NativeTextField
                label={t('studio.settings_nav_url', 'URL (chemin ou https://…)')}
                value={item.url}
                onChangeText={(value) => updateNavLink(index, 'url', value)}
                placeholder="/a-propos ou https://…"
                autoCapitalize="none"
                keyboardType="url"
                editable={!saving}
              />
            </View>
          ))
        )}
        <NativeButton
          label={t('studio.settings_nav_add', 'Ajouter un lien')}
          size="sm"
          variant="outline"
          onPress={addNavLink}
          disabled={saving || navigation.length >= 20}
        />
      </NativeCard>

      <NativeCard variant="outlined" padding="md" style={styles.formCard}>
        <NativeText variant="heading">
          {t('studio.settings_social_title', 'Réseaux sociaux')}
        </NativeText>
        {socialLinks.length === 0 ? (
          <NativeText variant="caption" tone="tertiary">
            {t('studio.settings_social_empty', 'Aucun réseau social configuré.')}
          </NativeText>
        ) : (
          socialLinks.map((link, index) => (
            <View key={`${link.platform}-${index}`} style={styles.itemBlock}>
              <View style={styles.itemHeader}>
                <NativeText variant="callout">{socialPlatformLabel(link.platform)}</NativeText>
                <NativeButton
                  label={t('studio.delete', 'Supprimer')}
                  accessibilityLabel={t('studio.settings_remove_social', 'Supprimer {platform}', {
                    platform: socialPlatformLabel(link.platform),
                  })}
                  size="sm"
                  variant="ghost"
                  onPress={() => removeSocialLink(index)}
                  disabled={saving}
                />
              </View>
              <NativeTextField
                label={t('studio.settings_social_url', 'URL du profil')}
                value={link.url}
                onChangeText={(value) => updateSocialLink(index, value)}
                placeholder="https://"
                autoCapitalize="none"
                keyboardType="url"
                editable={!saving}
              />
            </View>
          ))
        )}
        <NativeText variant="footnote" tone="secondary" style={styles.subheading}>
          {t('studio.settings_social_add', 'Ajouter un réseau')}
        </NativeText>
        <View style={styles.chipsRow}>
          {SOCIAL_PLATFORMS.filter(
            (platform) => !socialLinks.some((link) => link.platform === platform.id)
          ).map((platform) => (
            <NativeButton
              key={platform.id}
              label={platform.label}
              size="sm"
              variant="outline"
              onPress={() => addSocialLink(platform.id)}
              disabled={saving || socialLinks.length >= 20}
            />
          ))}
        </View>
      </NativeCard>

      <NativeCard variant="outlined" padding="md" style={styles.formCard}>
        <NativeText variant="heading">{t('studio.settings_domain_title', 'Domaine')}</NativeText>
        <NativeTextField
          label={t('studio.settings_subdomain', 'Sous-domaine')}
          value={subdomain}
          onChangeText={(value) => {
            setSubdomain(value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
            setMessage(null);
          }}
          placeholder="mon-media"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!saving}
          description={t('studio.settings_subdomain_hint', 'Adresse publique : {sub}.qoe.fi', {
            sub: subdomain.trim().toLowerCase() || '…',
          })}
        />
        {subdomainCheck.state === 'checking' ? (
          <NativeText variant="caption" tone="secondary">
            {t('studio.settings_subdomain_checking', 'Vérification de la disponibilité…')}
          </NativeText>
        ) : null}
        {subdomainCheck.state === 'available' ? (
          <NativeText variant="caption" tone="success">
            {t('studio.settings_subdomain_available', 'Sous-domaine disponible.')}
          </NativeText>
        ) : null}
        {subdomainCheck.state === 'unavailable' ? (
          <NativeInlineMessage
            tone="danger"
            message={
              subdomainCheck.reason ||
              t('studio.settings_subdomain_unavailable', 'Sous-domaine indisponible.')
            }
          />
        ) : null}
        <NativeTextField
          label={t('studio.settings_custom_domain', 'Domaine personnalisé')}
          value={customDomain}
          onChangeText={(value) => {
            setCustomDomain(value.toLowerCase().replace(/\s+/g, ''));
            setMessage(null);
          }}
          placeholder="monmedia.fr"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          editable={!saving}
          description={t(
            'studio.settings_custom_domain_hint',
            'Pointez un enregistrement CNAME vers cname.qoe.fi, puis saisissez le domaine. Vide = aucun domaine personnalisé.'
          )}
        />
        <NativeInlineMessage
          tone="info"
          message={t(
            'studio.settings_custom_domain_personal',
            'Domaine personnalisé disponible pour les médias et les profils personnels. Enregistrement CNAME : cname.qoe.fi.'
          )}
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
        label={t('studio.shortcut_media_create', 'Créer un média')}
        variant="outline"
        onPress={() => router.push('/studio/media-create' as Href)}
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
          'Les réglages du site (thème avancé, domaine, navigation et réseaux) sont enregistrés ici et s’appliquent au site public.'
        )}
      />
      <ActionSheet
        visible={themePicker !== null}
        title={
          themePicker === 'font'
            ? t('studio.settings_font_family', 'Police')
            : themePicker === 'layout'
              ? t('studio.settings_layout_style', 'Mise en page')
              : t('studio.settings_theme_mode', 'Mode de thème')
        }
        onClose={() => setThemePicker(null)}
        groups={[
          {
            items:
              themePicker === 'font'
                ? FONT_OPTIONS.map((option) => ({
                    key: option.id,
                    label: option.label,
                    onPress: () => {
                      update('fontFamily', option.id);
                      setThemePicker(null);
                    },
                  }))
                : themePicker === 'layout'
                  ? LAYOUT_OPTIONS.map((option) => ({
                      key: option.id,
                      label: t(option.labelKey, option.fallback),
                      onPress: () => {
                        update('layoutStyle', option.id);
                        setThemePicker(null);
                      },
                    }))
                  : THEME_OPTIONS.map((option) => ({
                      key: option.id,
                      label: t(option.labelKey, option.fallback),
                      onPress: () => {
                        update('themeMode', option.id);
                        setThemePicker(null);
                      },
                    })),
          },
        ]}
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
  subheading: {
    marginTop: Spacing.sm,
  },
  itemBlock: {
    gap: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  swatchPreview: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
  },
});
