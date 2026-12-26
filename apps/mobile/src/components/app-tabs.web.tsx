// =====================================================================
// 🗂️ AppTabs — VARIANTE WEB des onglets (remplace app-tabs.tsx sur web)
// =====================================================================
// Sur le web, on utilise `expo-router/ui` (Tabs/TabList/TabTrigger/TabSlot)
// pour rendre la barre de navigation haute à 5 onglets issus du manifeste
// (`Feed · Explorer · Activité · Messages · Profil`).
// 100 % `@qoe/ui/native` + `lucide-react-native` (sans composants legacy).
// =====================================================================

import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  type TabTriggerSlotProps,
  type TabListProps,
} from 'expo-router/ui';
import type { Href } from 'expo-router';
import { getMobileSurfaces, requireRouteName } from '@qoe/config/surfaces';
import { ArrowUpRight } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { ExternalLink } from './external-link';
import { NativeGlassSurface, NativeText, useNativeTheme } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { t } from '@/lib/i18n';

export default function AppTabs() {
  return (
    <Tabs>
      {/* Route active pleine hauteur. */}
      <TabSlot style={styles.slot} />
      {/* Barre d'onglets custom flottante en verre (haut de l'écran). */}
      <TabList asChild>
        <CustomTabList>
          {getMobileSurfaces('web').map((surface) => (
            <TabTrigger
              key={surface.id}
              name={requireRouteName(surface)}
              href={surface.path as Href}
              asChild
            >
              <TabButton>{surface.defaultLabel}</TabButton>
            </TabTrigger>
          ))}
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  const { palette } = useNativeTheme();
  const { ref: _ref, ...pressableProps } = props;
  void _ref;

  return (
    <Pressable {...pressableProps} style={({ pressed }) => pressed && styles.pressed}>
      <View
        style={[
          styles.tabButtonView,
          {
            backgroundColor: isFocused ? palette.surfaceSelected : 'transparent',
          },
        ]}
      >
        <NativeText
          variant={isFocused ? 'footnoteStrong' : 'footnote'}
          tone={isFocused ? 'default' : 'secondary'}
        >
          {children}
        </NativeText>
      </View>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const { palette } = useNativeTheme();

  return (
    <View {...props} style={styles.tabListContainer} pointerEvents="box-none">
      <NativeGlassSurface
        tier="chrome"
        borderRadius={32}
        containerStyle={styles.innerContainerWrap}
        style={styles.innerContainer}
      >
        <NativeText variant="heading" style={styles.brandText}>
          Qoe
        </NativeText>

        {props.children}

        <ExternalLink href="https://qoe.fi" asChild>
          <Pressable
            style={({ pressed }) => [styles.externalPressable, pressed && styles.pressed]}
            accessibilityRole="link"
            accessibilityLabel={t('nav.open_web', 'Ouvrir Qoe sur le web')}
          >
            <NativeText variant="link" tone="link">
              Web
            </NativeText>
            <ArrowUpRight size={14} color={palette.link} strokeWidth={2.1} />
          </Pressable>
        </ExternalLink>
      </NativeGlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    height: '100%',
  },
  tabListContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    width: '100%',
    padding: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    zIndex: 50,
  },
  innerContainerWrap: {
    flexGrow: 1,
    maxWidth: MaxContentWidth,
  },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  brandText: {
    marginRight: 'auto',
    letterSpacing: -0.4,
  },
  pressed: {
    opacity: 0.72,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.three,
  },
  externalPressable: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.one,
    marginLeft: Spacing.two,
  },
});
