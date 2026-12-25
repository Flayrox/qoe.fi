// =====================================================================
// 🔗 ExternalEmbed — Carte de lien (100 % Lucide, tokens v2)
// =====================================================================

import * as WebBrowser from 'expo-web-browser';
import { ExternalLink, Globe } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  NATIVE_RADII,
  NativeText,
  concentricRadius,
  useNativeTheme,
} from '@/components/ui';
import { extractFirstUrl, hostOf } from '@/lib/link-extract';

export { extractFirstUrl };

const CARD_PADDING = 10;

export function ExternalEmbed({ url }: { url: string }) {
  const { palette } = useNativeTheme();
  const host = hostOf(url);

  return (
    <Pressable
      onPress={() => void WebBrowser.openBrowserAsync(url)}
      accessibilityRole="link"
      accessibilityLabel={host}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: palette.border,
          backgroundColor: palette.surfaceElevated,
        },
        pressed ? { opacity: 0.72 } : null,
      ]}
    >
      <View style={[styles.favicon, { backgroundColor: palette.surfaceSelected }]}>
        <Globe size={18} color={palette.textSecondary} strokeWidth={1.85} />
      </View>
      <View style={styles.meta}>
        <NativeText variant="footnoteStrong" numberOfLines={1}>
          {host}
        </NativeText>
        <NativeText variant="caption" tone="secondary" numberOfLines={1}>
          {url}
        </NativeText>
      </View>
      <ExternalLink size={16} color={palette.textTertiary} strokeWidth={1.85} />
    </Pressable>
  );
}

/** Carte link à afficher sous un post si son texte contient une URL. */
export function ExternalEmbedFromText({ text }: { text: string }) {
  const url = extractFirstUrl(text);
  if (!url) return null;
  return <ExternalEmbed url={url} />;
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
    padding: CARD_PADDING,
    marginTop: 8,
  },
  favicon: {
    width: 38,
    height: 38,
    borderRadius: concentricRadius(NATIVE_RADII.md, CARD_PADDING),
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
});
