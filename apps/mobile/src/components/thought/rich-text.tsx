// =====================================================================
// ✍️ RichText — Rendu de texte avec liens / mentions / hashtags détectés
// =====================================================================
// Segmente le texte en tokens : URL → lien (expo-web-browser),
// @mention → profil, #tag → recherche. Couleur de base `palette.text`
// (contrasté sur OLED sombre & clair) et liens `palette.link` (0 hex).
// =====================================================================

import { MENTION_REGEX, TAG_REGEX, URL_REGEX, segmentText } from '@qoe/social';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { useNativeTheme } from '@/components/ui';

export function RichText({
  value,
  style,
  numberOfLines,
  authorHandle,
  onLinkPress,
}: {
  value: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  authorHandle?: string | null;
  onLinkPress?: (url: string) => void;
}) {
  const { palette } = useNativeTheme();
  const segments = useMemo(() => segmentText(value || ''), [value]);

  const openLink = (url: string) => {
    if (onLinkPress) {
      onLinkPress(url);
      return;
    }
    void WebBrowser.openBrowserAsync(url);
  };

  const openMention = (handle: string) => {
    router.push({ pathname: '/user/[username]', params: { username: handle } });
  };

  const openTag = (tag: string) => {
    router.push({ pathname: '/(tabs)/explore', params: { q: tag } });
  };

  return (
    <Text style={[{ color: palette.text }, style]} numberOfLines={numberOfLines}>
      {segments.map((seg, i) => {
        if (seg.kind === 'link') {
          return (
            <Text key={i} style={{ color: palette.link }} onPress={() => openLink(seg.url)}>
              {seg.value}
            </Text>
          );
        }
        if (seg.kind === 'mention') {
          const isSelf = authorHandle && seg.handle === authorHandle;
          return (
            <Text
              key={i}
              style={[styles.mention, { color: isSelf ? palette.textSecondary : palette.primary }]}
              onPress={() => openMention(seg.handle)}
            >
              {seg.value}
            </Text>
          );
        }
        if (seg.kind === 'tag') {
          return (
            <Text key={i} style={{ color: palette.link }} onPress={() => openTag(seg.tag)}>
              {seg.value}
            </Text>
          );
        }
        return <Text key={i}>{seg.value}</Text>;
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  mention: {
    fontWeight: '600',
  },
});

export { URL_REGEX, MENTION_REGEX, TAG_REGEX, segmentText };
