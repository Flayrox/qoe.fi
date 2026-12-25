// =====================================================================
// 🎨 MobileNativeUIProvider — branche le thème et les préférences de
// l'app sur la couche partagée `@qoe/ui/native`.
// =====================================================================
// Source unique : thème clair/sombre (ThemePreferenceProvider), contraste
// renforcé, animations réduites et échelle de texte (préférences serveur).
// Le provider est monté sous AuthProvider : la requête de préférences
// n'est activée qu'avec une session, pour éviter un appel anonyme raté.
// =====================================================================

import type { PropsWithChildren } from 'react';

import { NativeUIProvider, normalizeFontScale } from '@qoe/ui/native';
import { useAuth } from '@/features/auth/auth-provider';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useUserSettings } from '@/hooks/use-user-settings';

export function MobileNativeUIProvider({ children }: PropsWithChildren) {
  const scheme = useColorScheme();
  const { session } = useAuth();
  const { data: settings } = useUserSettings({ enabled: Boolean(session) });

  return (
    <NativeUIProvider
      mode={scheme}
      highContrast={settings?.highContrast ?? false}
      reduceMotion={settings?.reduceMotion ?? false}
      fontScale={normalizeFontScale(settings?.fontScale)}
    >
      {children}
    </NativeUIProvider>
  );
}
