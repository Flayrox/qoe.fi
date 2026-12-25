// =====================================================================
// ℹ️ ProfileAboutTab — Onglet « À propos » pour les profils Média
// =====================================================================

import { DEFAULT_DATE_OPTIONS, formatDate } from '@qoe/formatters';
import { getI18n } from '@qoe/i18n/core';
import type { PublicProfileData } from '@qoe/sdk/mobile';
import * as WebBrowser from 'expo-web-browser';
import { Calendar, ExternalLink, Globe, Heart, Link2, MapPin } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NativeListRow,
  NativeListSeparator,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { extractDomainLabel } from '@/features/profile/profile-helpers';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export function ProfileAboutTab({ profile }: { profile: PublicProfileData }) {
  const { palette } = useNativeTheme();
  const locale = getI18n().locale || 'fr';
  const joinedLabel = profile.createdAt
    ? formatDate(profile.createdAt, DEFAULT_DATE_OPTIONS, locale)
    : null;

  const openExternal = (rawUrl: string) => {
    const url = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    playHaptic('Light');
    void WebBrowser.openBrowserAsync(url);
  };

  const links: {
    key: string;
    label: string;
    value: string;
    url: string;
    icon: 'globe' | 'heart' | 'link';
  }[] = [];

  if (profile.website) {
    links.push({
      key: 'website',
      label: t('profile.about_website', 'Site web'),
      value: extractDomainLabel(profile.website),
      url: profile.website,
      icon: 'globe',
    });
  }
  if (profile.customDomain) {
    links.push({
      key: 'custom-domain',
      label: t('profile.about_publication', 'Publication'),
      value: extractDomainLabel(profile.customDomain),
      url: profile.customDomain,
      icon: 'globe',
    });
  }
  if (profile.supportUrl) {
    links.push({
      key: 'support',
      label: t('profile.about_support', 'Soutenir'),
      value: extractDomainLabel(profile.supportUrl),
      url: profile.supportUrl,
      icon: 'heart',
    });
  }
  if (profile.socialLinks && profile.socialLinks.length > 0) {
    for (const [index, social] of profile.socialLinks.entries()) {
      if (!social?.url) continue;
      links.push({
        key: `social-${index}-${social.platform}`,
        label: social.platform || t('profile.about_link', 'Lien'),
        value: extractDomainLabel(social.url),
        url: social.url,
        icon: 'link',
      });
    }
  }

  return (
    <View style={styles.container}>
      {profile.heroText ? (
        <View style={styles.section}>
          <NativeText variant="overline" tone="secondary">
            {t('profile.about_presentation', 'Présentation').toLocaleUpperCase()}
          </NativeText>
          <NativeText variant="body" style={styles.bioText}>
            {profile.heroText}
          </NativeText>
        </View>
      ) : null}

      <View
        style={[
          styles.infoCard,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
          },
        ]}
      >
        {profile.onboardingText ? (
          <View style={styles.metaRow}>
            <MapPin size={16} color={palette.textSecondary} strokeWidth={1.85} />
            <NativeText variant="footnote" tone="secondary">
              {profile.onboardingText}
            </NativeText>
          </View>
        ) : null}
        {joinedLabel ? (
          <View style={styles.metaRow}>
            <Calendar size={16} color={palette.textSecondary} strokeWidth={1.85} />
            <NativeText variant="footnote" tone="secondary">
              {t('profile.about_joined', 'Actif depuis {date}', { date: joinedLabel })}
            </NativeText>
          </View>
        ) : null}
      </View>

      {links.length > 0 ? (
        <View style={styles.section}>
          <NativeText variant="overline" tone="secondary">
            {t('profile.about_links', 'Liens').toLocaleUpperCase()}
          </NativeText>
          <View
            style={[
              styles.linksCard,
              {
                backgroundColor: palette.card,
                borderColor: palette.border,
              },
            ]}
          >
            {links.map((link, index) => {
              const Icon = link.icon === 'globe' ? Globe : link.icon === 'heart' ? Heart : Link2;
              return (
                <View key={link.key}>
                  {index > 0 ? <NativeListSeparator inset={52} /> : null}
                  <NativeListRow
                    label={link.label}
                    description={link.value}
                    leading={<Icon size={18} color={palette.textSecondary} strokeWidth={1.85} />}
                    right={
                      <ExternalLink size={16} color={palette.textSecondary} strokeWidth={1.85} />
                    }
                    showChevron={false}
                    onPress={() => openExternal(link.url)}
                  />
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.four,
  },
  section: {
    gap: Spacing.two,
  },
  bioText: {
    lineHeight: 22,
  },
  infoCard: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  linksCard: {
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
});
