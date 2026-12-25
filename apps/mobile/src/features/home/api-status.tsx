import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Loader, WifiOff } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { NativeText, useNativeTheme } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { getApiBaseUrl } from '@/lib/api';
import { t } from '@/lib/i18n';

/**
 * Carte de démonstration : prouve que l'app mobile atteint l'API Go
 * (apps/api). On sonde `/healthz` (public) plutôt que le feed, qui
 * exige un JWT — la carte reflète la connectivité, pas l'auth.
 */
export function ApiStatus() {
  const { palette } = useNativeTheme();
  const { isPending, isError } = useQuery({
    queryKey: ['api', 'health'],
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/healthz`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return res.json() as Promise<{ status: string }>;
    },
  });

  const label = isPending
    ? t('api_status.connecting', 'API qoefi · connexion…')
    : isError
      ? t('api_status.unavailable', 'API qoefi · indisponible')
      : t('api_status.connected', 'API qoefi · connectée');

  const Icon = isPending ? Loader : isError ? WifiOff : CheckCircle2;
  const iconColor = isPending
    ? palette.textSecondary
    : isError
      ? palette.destructive
      : palette.success;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
      ]}
    >
      <Icon size={14} color={iconColor} strokeWidth={2} />
      <NativeText
        variant="footnote"
        tone={isError ? 'danger' : isPending ? 'secondary' : 'success'}
      >
        {label}
      </NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
