// =====================================================================
// 🎛️ Studio mobile — coquille des écrans (navigation unifiée)
// =====================================================================
// Le studio partage la coquille de la lecture : même `AppDrawer`, même geste,
// même animation d'ouverture, et la même `Sidebar` qui change de contenu et
// d'accent en mode studio. Cette coquille ne porte plus qu'un en-tête en
// verre liquide (même rendu que le `LiquidTabBar`), le sélecteur d'espace de
// travail et le conteneur des écrans.
// =====================================================================

import { router, type Href } from 'expo-router';
import { ArrowLeft, ChevronDown, Menu } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDrawer } from '@/components/drawer/drawer-context';
import {
  ActionSheet,
  NativeAccentProvider,
  NativeAvatar,
  NativeGlassSurface,
  NativeIconButton,
  NativeScreen,
  NativeText,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace, type StudioWorkspaceItem } from '@/features/studio/studio-context';
import { workspaceRoleLabel, workspaceUser } from '@/features/studio/studio-workspace-meta';
import { t } from '@/lib/i18n';

export interface StudioScreenShellProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Désactive le scroll interne (écrans avec leur propre liste). */
  scroll?: boolean;
  headerRight?: ReactNode;
  /** Affiche un bouton retour vers cet écran (éditeur, sous-écrans). */
  backTo?: Href;
  contentContainerStyle?: { paddingTop?: number; paddingBottom?: number; gap?: number };
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
}

export function StudioScreenShell({
  title,
  subtitle,
  children,
  scroll = true,
  headerRight,
  backTo,
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
}: StudioScreenShellProps) {
  return (
    <NativeAccentProvider accent="studio">
      <StudioShellFrame
        title={title}
        subtitle={subtitle}
        scroll={scroll}
        headerRight={headerRight}
        backTo={backTo}
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      >
        {children}
      </StudioShellFrame>
    </NativeAccentProvider>
  );
}

function StudioShellFrame({
  title,
  subtitle,
  children,
  scroll,
  headerRight,
  backTo,
  contentContainerStyle,
  keyboardShouldPersistTaps,
}: StudioScreenShellProps) {
  const { palette, scheme } = useNativeTheme();
  const { openDrawer } = useDrawer();
  const { me, workspaces, selectedWorkspace, selectWorkspace } = useStudioWorkspace();
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  const workspaceLabel =
    selectedWorkspace?.name ||
    selectedWorkspace?.slug ||
    t('studio.workspace_default', 'Ma publication');

  const switchWorkspace = (workspace: StudioWorkspaceItem) => {
    selectWorkspace(workspace.id);
    setWorkspaceOpen(false);
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.sidebar }]}>
      {/* ─── En-tête flottant en verre liquide (même rendu que le LiquidTabBar) ─── */}
      <SafeAreaView edges={['top']} style={{ backgroundColor: palette.sidebar }}>
        <View style={styles.headerWrap}>
          <NativeGlassSurface borderRadius={28} colorScheme={scheme} style={styles.topBar}>
            {backTo ? (
              <NativeIconButton
                variant="plain"
                size="md"
                accessibilityLabel={t('common.back', 'Retour')}
                onPress={() => {
                  if (router.canGoBack()) router.back();
                  else router.replace(backTo);
                }}
                icon={<ArrowLeft size={20} color={palette.text} strokeWidth={2.1} />}
              />
            ) : (
              <NativeIconButton
                variant="plain"
                size="md"
                accessibilityLabel={t('studio.menu_open', 'Ouvrir le menu du studio')}
                onPress={openDrawer}
                icon={<Menu size={20} color={palette.text} strokeWidth={2.1} />}
              />
            )}

            <View style={styles.topCenter} pointerEvents="box-none">
              <NativeText variant="subheading" numberOfLines={1} align="center">
                {title}
              </NativeText>
              {subtitle ? (
                <NativeText variant="micro" tone="secondary" numberOfLines={1} align="center">
                  {subtitle}
                </NativeText>
              ) : null}
            </View>

            <View style={styles.topRight}>
              {headerRight}
              {selectedWorkspace ? (
                <Pressable
                  onPress={() => setWorkspaceOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('studio.workspace_switch', 'Changer d’espace de travail')}
                  style={({ pressed }) => [
                    styles.workspaceChip,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <NativeAvatar
                    user={workspaceUser(selectedWorkspace, me?.name ?? undefined)}
                    size="xs"
                    sizeNumber={26}
                    type={selectedWorkspace.type}
                  />
                  <NativeText
                    variant="footnoteStrong"
                    numberOfLines={1}
                    style={styles.workspaceChipText}
                  >
                    {workspaceLabel}
                  </NativeText>
                  <ChevronDown size={14} color={palette.textSecondary} strokeWidth={2.2} />
                </Pressable>
              ) : null}
            </View>
          </NativeGlassSurface>
        </View>
      </SafeAreaView>

      {/* ─── Contenu ─── */}
      <NativeScreen
        scroll={scroll}
        edges={['bottom']}
        padded
        style={{ backgroundColor: palette.sidebar }}
        contentContainerStyle={[
          styles.content,
          scroll ? { paddingBottom: 96 } : null,
          contentContainerStyle,
        ]}
        scrollProps={{ keyboardShouldPersistTaps }}
      >
        {children}
      </NativeScreen>

      {/* ─── Sélecteur d'espace de travail ─── */}
      <ActionSheet
        visible={workspaceOpen}
        title={t('studio.workspace_title', 'Espace de travail')}
        onClose={() => setWorkspaceOpen(false)}
        groups={[
          {
            items: workspaces.map((workspace) => ({
              key: workspace.id,
              label:
                (workspace.name ||
                  workspace.slug ||
                  t('studio.workspace_default', 'Ma publication')) +
                (workspace.type === 'MEDIA' ? ` · ${workspaceRoleLabel(workspace.role)}` : ''),
              icon: { ios: 'building.2', android: 'business', web: 'business' } as const,
              onPress: () => switchWorkspace(workspace),
            })),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerWrap: {
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 8,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 54,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  topCenter: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  workspaceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingLeft: 4,
    paddingRight: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 142,
  },
  workspaceChipText: {
    flexShrink: 1,
    maxWidth: 68,
  },
  content: {
    paddingTop: Spacing.sm,
    gap: Spacing.md,
  },
});
