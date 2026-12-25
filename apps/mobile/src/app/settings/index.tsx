// =====================================================================
// ⚙️ Route /settings — Réglages directs avec recherche instantanée
// =====================================================================
// Recherche temps réel via `NativeSearchPill` sur l'index statique
// `settings-search.ts` (sections, sous-réglages et mots-clés FR/EN).
// 100 % Lucide, `useNativeTheme()`, opaque OLED/blanc, safe-area dynamique.
// =====================================================================

import { router, type Href } from 'expo-router';
import {
  Activity,
  Bell,
  ChevronRight,
  CreditCard,
  Download,
  EyeOff,
  FileText,
  Globe,
  Info,
  KeyRound,
  LifeBuoy,
  Lock,
  Palette,
  Scale,
  SearchX,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  NativeCard,
  NativeEmptyState,
  NativeListSeparator,
  NativeSearchPill,
  NativeUserIdentity,
  useNativeTheme,
} from '@/components/ui';
import { useMe } from '@/hooks/use-me';
import {
  filterSettingsIndex,
  getSettingsSearchIndex,
  type SettingsSearchIconKey,
} from '@/features/settings/settings-search';
import {
  SettingsLinkRow,
  SettingsRowSeparator,
  SettingsScreenShell,
  SettingsSection,
} from '@/features/settings/settings-ui';
import { UpdateCheckRow } from '@/features/updates/updates-controls';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

const SEARCH_ICON_MAP: Record<SettingsSearchIconKey, LucideIcon> = {
  user: UserRound,
  users: Users,
  info: Info,
  palette: Palette,
  globe: Globe,
  bell: Bell,
  shield: Shield,
  lock: Lock,
  download: Download,
  'credit-card': CreditCard,
  sparkles: Sparkles,
  'file-text': FileText,
  activity: Activity,
  'life-buoy': LifeBuoy,
  scale: Scale,
  wrench: Wrench,
  key: KeyRound,
  'eye-off': EyeOff,
  trash: Trash2,
  sliders: SlidersHorizontal,
  smartphone: Smartphone,
};

export default function SettingsRoute() {
  const { data: me } = useMe();
  const { palette } = useNativeTheme();
  const [query, setQuery] = useState('');

  const searchIndex = useMemo(() => getSettingsSearchIndex(t, { includeDev: __DEV__ }), []);
  const trimmedQuery = query.trim();
  const results = useMemo(
    () => (trimmedQuery ? filterSettingsIndex(searchIndex, trimmedQuery) : []),
    [searchIndex, trimmedQuery]
  );

  const navigate = (route: Href) => {
    router.push(route);
  };

  return (
    <SettingsScreenShell
      title={t('settings.title', 'Réglages')}
      subtitle={t('settings.subtitle', 'Compte, apparence, confidentialité')}
    >
      <NativeSearchPill
        value={query}
        onChangeText={setQuery}
        placeholder={t(
          'settings.search_placeholder',
          'Rechercher un réglage (2FA, police, export…)'
        )}
        accessibilityLabel={t('settings.search_a11y', 'Rechercher dans les réglages')}
        clearAccessibilityLabel={t('common.clear', 'Effacer')}
        cancelLabel={t('common.cancel', 'Annuler')}
        onCancel={() => setQuery('')}
      />

      {trimmedQuery ? (
        results.length > 0 ? (
          <SettingsSection title={t('settings.search_results', 'Résultats')}>
            {results.map((entry, index) => {
              const Icon = SEARCH_ICON_MAP[entry.icon] ?? Info;
              return (
                <View key={entry.id}>
                  {index > 0 ? <NativeListSeparator inset="icon" /> : null}
                  <SettingsLinkRow
                    icon={Icon}
                    label={entry.title}
                    description={`${entry.section} · ${entry.description}`}
                    onPress={() => {
                      playHaptic('Selection');
                      navigate(entry.route as Href);
                    }}
                  />
                </View>
              );
            })}
          </SettingsSection>
        ) : (
          <View style={styles.emptyWrap}>
            <NativeEmptyState
              icon={<SearchX size={28} color={palette.textTertiary} strokeWidth={1.75} />}
              message={t('settings.search_empty', 'Aucun réglage trouvé pour « {query} ».', {
                query: trimmedQuery,
              })}
            />
          </View>
        )
      ) : (
        <>
          {me ? (
            <NativeCard variant="outlined" padding="none">
              <NativeUserIdentity
                user={{
                  id: me.id,
                  name: me.name,
                  username: me.username,
                  logoUrl: me.logoUrl,
                  isCertified: me.isCertified,
                }}
                size="md"
                handle="below"
                ring="subtle"
                role={
                  me.role === 'superadmin' || me.role === 'ADMIN'
                    ? 'admin'
                    : me.role === 'creator'
                      ? 'author'
                      : null
                }
                onPress={() => {
                  playHaptic('Selection');
                  navigate('/settings/edit-profile');
                }}
                accessibilityLabel={t('settings.profile', 'Profil')}
                style={styles.profileCard}
                trailing={<ChevronRight size={18} color={palette.textTertiary} strokeWidth={2} />}
              />
            </NativeCard>
          ) : null}

          <SettingsSection title={t('settings.section_account', 'Compte')}>
            <SettingsLinkRow
              icon={UserRound}
              label={t('settings.profile', 'Profil')}
              description={t('settings.profile_desc', 'Nom, bio, photo, bannière, localisation')}
              onPress={() => navigate('/settings/edit-profile')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Users}
              label={t('settings.accounts', 'Comptes & sessions')}
              description={t('settings.accounts_desc', 'Basculer, ajouter ou retirer un compte')}
              onPress={() => navigate('/settings/accounts')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Info}
              label={t('settings.account_info', 'Informations du compte')}
              description={t(
                'settings.account_info_desc',
                'Email, rôle, mot de passe, déconnexion'
              )}
              onPress={() => navigate('/settings/account')}
            />
          </SettingsSection>

          <SettingsSection title={t('settings.section_experience', 'Expérience')}>
            <SettingsLinkRow
              icon={Palette}
              label={t('settings.appearance', 'Apparence & lecture')}
              description={t('settings.appearance_desc', 'Thème clair/sombre, taille du texte')}
              onPress={() => navigate('/settings/appearance')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Globe}
              label={t('settings.language', 'Langue')}
              description={t('settings.language_desc', 'Français ou English')}
              onPress={() => navigate('/settings/language')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Bell}
              label={t('settings.notifications', 'Notifications')}
              description={t('settings.notifications_desc', 'Emails et notifications d’activité')}
              onPress={() => navigate('/settings/notifications')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Shield}
              label={t('settings.privacy', 'Confidentialité')}
              description={t('settings.privacy_desc', 'Visibilité, mentions, mots masqués')}
              onPress={() => navigate('/settings/privacy')}
            />
          </SettingsSection>

          <SettingsSection title={t('settings.section_danger', 'Données & sécurité')}>
            <SettingsLinkRow
              icon={Lock}
              label={t('settings.security', 'Sécurité')}
              description={t('settings.security_desc', '2FA, fournisseurs connectés, sessions')}
              onPress={() => navigate('/settings/security')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Download}
              label={t('settings.data', 'Données & suppression')}
              description={t('settings.data_desc', 'Export, suppression du compte')}
              onPress={() => navigate('/settings/data')}
            />
          </SettingsSection>

          <SettingsSection title={t('settings.section_billing', 'Abonnements & nouveautés')}>
            <SettingsLinkRow
              icon={CreditCard}
              label={t('settings.billing', 'Facturation & abonnements')}
              description={t(
                'settings.billing_desc',
                'Portefeuille, newsletters suivies, Qoe Plus'
              )}
              onPress={() => navigate('/billing' as Href)}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Sparkles}
              label={t('settings.whats_new', 'Nouveautés')}
              description={t('settings.whats_new_desc', 'Dernières améliorations de Qoe')}
              onPress={() => navigate('/whats-new' as Href)}
            />
          </SettingsSection>

          <SettingsSection title={t('settings.about', 'À propos')}>
            <SettingsLinkRow
              icon={FileText}
              label={t('settings.legal', 'Documents légaux')}
              description={t('settings.legal_desc', 'Conditions, confidentialité, cookies')}
              onPress={() => navigate('/legal')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Activity}
              label={t('settings.status', 'État du service')}
              description={t('settings.status_desc', 'Disponibilité de l’API et des services')}
              onPress={() => navigate('/service-status')}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={LifeBuoy}
              label={t('settings.support', 'Support & aide')}
              description={t('settings.support_desc', 'Centre d’aide, tickets et recours')}
              onPress={() => navigate('/support' as Href)}
            />
            <SettingsRowSeparator />
            <SettingsLinkRow
              icon={Scale}
              label={t('settings.appeals', 'Recours de modération')}
              description={t(
                'settings.appeals_desc',
                'Contester une mesure et suivre vos dossiers'
              )}
              onPress={() => navigate('/settings/appeals')}
            />
            <SettingsRowSeparator />
            <UpdateCheckRow />
          </SettingsSection>

          {__DEV__ ? (
            <SettingsSection title={t('settings.section_dev', 'Développement')}>
              <SettingsLinkRow
                icon={Wrench}
                label={t('dev.lab_title', 'Laboratoire UI')}
                description={t(
                  'dev.lab_settings_desc',
                  'Tous les composants mobiles et leurs états'
                )}
                onPress={() => navigate('/dev/ui-lab')}
              />
            </SettingsSection>
          ) : null}
        </>
      )}
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    padding: 16,
  },
  emptyWrap: {
    paddingVertical: 32,
  },
});
