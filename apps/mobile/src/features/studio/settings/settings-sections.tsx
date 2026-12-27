import type { StudioCategory } from '@qoe/sdk/mobile';
import { View } from 'react-native';

import {
  NativeButton,
  NativeCard,
  NativeInlineMessage,
  NativeText,
  NativeTextField,
  NativeToggleRow,
} from '@/components/ui';
import { t } from '@/lib/i18n';

import {
  SOCIAL_PLATFORMS,
  socialPlatformLabel,
  type NavLinkDraft,
  type SocialLinkDraft,
  type SubdomainCheckState,
} from './settings-helpers';
import { styles } from './settings-styles';

export function SettingsNavigationSection({
  saving,
  showHomeInNav,
  showThoughtsInNav,
  showAboutInNav,
  categories,
  categoryById,
  navigation,
  isCategoryHidden,
  onUpdateSiteOption,
  onToggleCategoryHidden,
  onMoveNavLink,
  onRemoveNavLink,
  onUpdateNavLink,
  onAddNavLink,
}: {
  saving: boolean;
  showHomeInNav: boolean;
  showThoughtsInNav: boolean;
  showAboutInNav: boolean;
  categories: StudioCategory[];
  categoryById: Map<string, StudioCategory>;
  navigation: NavLinkDraft[];
  isCategoryHidden: (categoryId: string) => boolean;
  onUpdateSiteOption: (key: string, value: unknown) => void;
  onToggleCategoryHidden: (categoryId: string) => void;
  onMoveNavLink: (index: number, delta: -1 | 1) => void;
  onRemoveNavLink: (index: number) => void;
  onUpdateNavLink: (index: number, field: 'label' | 'url', value: string) => void;
  onAddNavLink: () => void;
}) {
  return (
    <NativeCard variant="outlined" padding="md" style={styles.formCard}>
      <NativeText variant="heading">
        {t('studio.settings_navigation_title', 'Navigation')}
      </NativeText>
      <NativeToggleRow
        label={t('studio.settings_nav_home', 'Afficher « Accueil » dans le menu')}
        value={showHomeInNav}
        onValueChange={(value) => onUpdateSiteOption('showHomeInNav', value)}
        disabled={saving}
      />
      <NativeToggleRow
        label={t('studio.settings_nav_thoughts', 'Afficher « Pensées » dans le menu')}
        value={showThoughtsInNav}
        onValueChange={(value) => onUpdateSiteOption('showThoughtsInNav', value)}
        disabled={saving}
      />
      <NativeToggleRow
        label={t('studio.settings_nav_about', 'Afficher « À propos » dans le menu')}
        value={showAboutInNav}
        onValueChange={(value) => onUpdateSiteOption('showAboutInNav', value)}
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
            onValueChange={() => onToggleCategoryHidden(category.id)}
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
                  onPress={() => onMoveNavLink(index, -1)}
                  disabled={saving || index === 0}
                />
                <NativeButton
                  label="↓"
                  accessibilityLabel={t('studio.settings_move_down', 'Descendre')}
                  size="sm"
                  variant="ghost"
                  onPress={() => onMoveNavLink(index, 1)}
                  disabled={saving || index === navigation.length - 1}
                />
                <NativeButton
                  label={t('studio.delete', 'Supprimer')}
                  accessibilityLabel={t('studio.settings_remove_link', 'Supprimer le lien')}
                  size="sm"
                  variant="ghost"
                  onPress={() => onRemoveNavLink(index)}
                  disabled={saving}
                />
              </View>
            </View>
            <NativeTextField
              label={t('studio.settings_nav_label', 'Libellé')}
              value={item.label}
              onChangeText={(value) => onUpdateNavLink(index, 'label', value)}
              placeholder={t('studio.settings_nav_label_placeholder', 'Mon lien')}
              maxLength={80}
              editable={!saving}
            />
            <NativeTextField
              label={t('studio.settings_nav_url', 'URL (chemin ou https://…)')}
              value={item.url}
              onChangeText={(value) => onUpdateNavLink(index, 'url', value)}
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
        onPress={onAddNavLink}
        disabled={saving || navigation.length >= 20}
      />
    </NativeCard>
  );
}

export function SettingsSocialSection({
  saving,
  socialLinks,
  onRemoveSocialLink,
  onUpdateSocialLink,
  onAddSocialLink,
}: {
  saving: boolean;
  socialLinks: SocialLinkDraft[];
  onRemoveSocialLink: (index: number) => void;
  onUpdateSocialLink: (index: number, url: string) => void;
  onAddSocialLink: (platform: string) => void;
}) {
  return (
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
                onPress={() => onRemoveSocialLink(index)}
                disabled={saving}
              />
            </View>
            <NativeTextField
              label={t('studio.settings_social_url', 'URL du profil')}
              value={link.url}
              onChangeText={(value) => onUpdateSocialLink(index, value)}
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
            onPress={() => onAddSocialLink(platform.id)}
            disabled={saving || socialLinks.length >= 20}
          />
        ))}
      </View>
    </NativeCard>
  );
}

export function SettingsDomainSection({
  saving,
  subdomain,
  customDomain,
  subdomainCheck,
  onChangeSubdomain,
  onChangeCustomDomain,
}: {
  saving: boolean;
  subdomain: string;
  customDomain: string;
  subdomainCheck: SubdomainCheckState;
  onChangeSubdomain: (value: string) => void;
  onChangeCustomDomain: (value: string) => void;
}) {
  return (
    <NativeCard variant="outlined" padding="md" style={styles.formCard}>
      <NativeText variant="heading">{t('studio.settings_domain_title', 'Domaine')}</NativeText>
      <NativeTextField
        label={t('studio.settings_subdomain', 'Sous-domaine')}
        value={subdomain}
        onChangeText={onChangeSubdomain}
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
        onChangeText={onChangeCustomDomain}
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
  );
}
