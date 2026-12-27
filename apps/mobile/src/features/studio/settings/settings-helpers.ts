import { t } from '@/lib/i18n';
import type { StudioPublisherSettings } from '@qoe/sdk/mobile';

export type ThemePicker = 'font' | 'layout' | 'theme' | null;

export const FONT_OPTIONS = [
  { id: 'sans', label: 'Inter (Sans-serif)' },
  { id: 'outfit', label: 'Outfit (Moderne)' },
  { id: 'space-grotesk', label: 'Space Grotesk (Tech)' },
  { id: 'serif', label: 'Playfair Display (Serif)' },
] as const;

export const LAYOUT_OPTIONS = [
  { id: 'minimal', labelKey: 'studio.settings_layout_minimal', fallback: 'Minimal' },
  { id: 'magazine', labelKey: 'studio.settings_layout_magazine', fallback: 'Magazine' },
  { id: 'brutalist', labelKey: 'studio.settings_layout_brutalist', fallback: 'Brutaliste' },
] as const;

export const THEME_OPTIONS = [
  { id: 'system', labelKey: 'studio.settings_theme_system', fallback: 'Système' },
  { id: 'light', labelKey: 'studio.settings_theme_light', fallback: 'Clair' },
  { id: 'dark', labelKey: 'studio.settings_theme_dark', fallback: 'Sombre' },
] as const;

// Presets couleur de thème publication (hex requis par le sélecteur couleur).
export const ACCENT_SWATCHES = [
  { key: 'studio.settings_color_vermilion', fallback: 'Vermillon', hex: '#EE4B2B' },
  { key: 'studio.settings_color_emerald', fallback: 'Émeraude', hex: '#10B981' },
  { key: 'studio.settings_color_royal', fallback: 'Bleu royal', hex: '#3B82F6' },
  { key: 'studio.settings_color_orchid', fallback: 'Orchidée', hex: '#D946EF' },
  { key: 'studio.settings_color_amber', fallback: 'Ambre', hex: '#F59E0B' },
  { key: 'studio.settings_color_charcoal', fallback: 'Anthracite', hex: '#3F3F46' },
] as const;

export const SOCIAL_PLATFORMS = [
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

export function socialPlatformLabel(platform: string): string {
  return SOCIAL_PLATFORMS.find((item) => item.id === platform)?.label ?? platform;
}

export interface SettingsForm {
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

export interface NavLinkDraft {
  label: string;
  url: string;
}

export interface SocialLinkDraft {
  platform: string;
  url: string;
}

export interface SubdomainCheckState {
  state: 'idle' | 'checking' | 'available' | 'unavailable';
  reason?: string;
}

export function formFromSettings(settings: StudioPublisherSettings): SettingsForm {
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

export function fontLabel(id: string): string {
  return FONT_OPTIONS.find((option) => option.id === id)?.label ?? id;
}

export function layoutLabel(id: string): string {
  if (!id) return t('studio.settings_layout_default', 'Par défaut');
  const option = LAYOUT_OPTIONS.find((item) => item.id === id);
  return option ? t(option.labelKey, option.fallback) : id;
}

export function themeLabel(id: string): string {
  if (!id) return t('studio.settings_theme_default', 'Par défaut');
  const option = THEME_OPTIONS.find((item) => item.id === id);
  return option ? t(option.labelKey, option.fallback) : id;
}
