import { Crown, Eye, PenLine, Shield } from 'lucide-react-native';

import {
  formatStudioDateOrDash,
  formatStudioDateTimeOrDash,
} from '@/features/studio/studio-format';
import { t } from '@/lib/i18n';
import { platformHostname } from '@/lib/links';
import type {
  StudioMediaAuditEntry,
  StudioMediaInviteLink,
  StudioMediaMember,
} from '@qoe/sdk/mobile';

// ─── Rôles & permissions (miroir de @qoe/auth/media + permissions Go) ──

export const ALL_MEDIA_PERMISSIONS = [
  'media:manage_members',
  'media:manage_settings',
  'media:manage_billing',
  'media:manage_categories',
  'media:manage_newsletter',
  'media:publish:any',
  'media:edit:any',
  'media:delete:any',
  'media:review',
  'media:view_analytics',
  'media:create_articles',
  'media:edit_own',
  'api_keys:manage',
  'subscribers:import_request',
] as const;

export const ROLE_DEFAULT_PERMS: Record<string, string[]> = {
  owner: [...ALL_MEDIA_PERMISSIONS],
  editor: [
    'media:manage_categories',
    'media:manage_newsletter',
    'media:publish:any',
    'media:edit:any',
    'media:delete:any',
    'media:review',
    'media:view_analytics',
    'media:create_articles',
    'media:edit_own',
  ],
  writer: ['media:create_articles', 'media:edit_own'],
  viewer: [],
};

export const ASSIGNABLE_ROLES = ['editor', 'writer', 'viewer'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const ROLE_ICONS = {
  owner: Crown,
  editor: Shield,
  writer: PenLine,
  viewer: Eye,
} as const;

export function roleLabel(role: string): string {
  switch (role) {
    case 'owner':
      return t('studio.media_role_owner', 'Propriétaire');
    case 'editor':
      return t('studio.media_role_editor', 'Éditeur');
    case 'writer':
      return t('studio.media_role_writer', 'Rédacteur');
    case 'viewer':
      return t('studio.media_role_viewer', 'Lecteur');
    default:
      return role;
  }
}

export function roleTone(role: string): 'brand' | 'info' | 'neutral' | 'outline' {
  switch (role) {
    case 'owner':
      return 'brand';
    case 'editor':
      return 'info';
    case 'writer':
      return 'neutral';
    default:
      return 'outline';
  }
}

export function permissionLabel(permission: string): string {
  switch (permission) {
    case 'media:manage_members':
      return t('studio.media_perm_manage_members', 'Gérer les membres');
    case 'media:manage_settings':
      return t('studio.media_perm_manage_settings', 'Design & SEO');
    case 'media:manage_billing':
      return t('studio.media_perm_manage_billing', 'Monétisation');
    case 'media:manage_categories':
      return t('studio.media_perm_manage_categories', 'Catégories');
    case 'media:manage_newsletter':
      return t('studio.media_perm_manage_newsletter', 'Newsletter');
    case 'media:publish:any':
      return t('studio.media_perm_publish_any', 'Publier');
    case 'media:edit:any':
      return t('studio.media_perm_edit_any', 'Éditer tout');
    case 'media:delete:any':
      return t('studio.media_perm_delete_any', 'Supprimer');
    case 'media:review':
      return t('studio.media_perm_review', 'Approbation');
    case 'media:view_analytics':
      return t('studio.media_perm_view_analytics', 'Analytics');
    case 'media:create_articles':
      return t('studio.media_perm_create_articles', 'Écrire');
    case 'media:edit_own':
      return t('studio.media_perm_edit_own', 'Éditer ses écrits');
    case 'api_keys:manage':
      return t('studio.media_perm_manage_api_keys', 'Gérer les clés API');
    case 'subscribers:import_request':
      return t('studio.media_perm_import_subscribers', 'Importer des abonnés');
    default:
      return permission;
  }
}

/** Permissions effectives : base du rôle + overrides « perm » / « -perm ». */
export function effectivePermissions(
  member: Pick<StudioMediaMember, 'role' | 'permissions'>
): string[] {
  const set = new Set<string>(ROLE_DEFAULT_PERMS[member.role] ?? []);
  for (const override of member.permissions ?? []) {
    if (override.startsWith('-')) set.delete(override.slice(1));
    else if (override) set.add(override);
  }
  const ordered = ALL_MEDIA_PERMISSIONS.filter((permission) => set.has(permission));
  const extra = [...set].filter(
    (permission) => !(ALL_MEDIA_PERMISSIONS as readonly string[]).includes(permission)
  );
  return [...ordered, ...extra.sort()];
}

export function memberDisplayName(member: StudioMediaMember): string {
  return (
    member.user.name || member.user.username || t('studio.media_member_unknown', 'Membre sans nom')
  );
}

export function formatMediaDate(value?: string | null): string {
  return formatStudioDateOrDash(value);
}

export function formatMediaDateTime(value?: string | null): string {
  return formatStudioDateTimeOrDash(value);
}

function auditString(metadata: Record<string, unknown>, key: string): string {
  const value = metadata[key];
  return typeof value === 'string' ? value : '';
}

function auditFieldLabel(field: string): string {
  switch (field) {
    case 'title':
      return t('studio.audit_field_title', 'titre');
    case 'slug':
      return t('studio.audit_field_slug', 'permalien');
    case 'content':
      return t('studio.audit_field_content', 'contenu');
    case 'paywall':
      return t('studio.audit_field_paywall', 'paywall');
    case 'status':
      return t('studio.audit_field_status', 'statut');
    case 'category':
      return t('studio.audit_field_category', 'catégorie');
    case 'seo':
      return t('studio.audit_field_seo', 'SEO');
    case 'image':
      return t('studio.audit_field_image', 'image');
    case 'options':
      return t('studio.audit_field_options', 'options de lecture');
    case 'name':
      return t('studio.audit_field_name', 'nom');
    case 'bio':
      return t('studio.audit_field_bio', 'bio');
    case 'logoUrl':
      return t('studio.audit_field_logo', 'logo');
    case 'subdomain':
      return t('studio.audit_field_subdomain', 'sous-domaine');
    case 'customDomain':
      return t('studio.audit_field_custom_domain', 'domaine');
    case 'accentColor':
      return t('studio.audit_field_accent_color', 'couleur');
    case 'heroText':
      return t('studio.audit_field_hero_text', 'accroche');
    case 'headerImageUrl':
      return t('studio.audit_field_header_image', 'bannière');
    case 'footerText':
      return t('studio.audit_field_footer_text', 'pied de page');
    case 'themeMode':
      return t('studio.audit_field_theme_mode', 'thème');
    case 'layoutStyle':
      return t('studio.audit_field_layout_style', 'mise en page');
    case 'seoTitle':
      return t('studio.audit_field_seo_title', 'titre SEO');
    case 'seoDescription':
      return t('studio.audit_field_seo_description', 'description SEO');
    case 'allowIndexing':
      return t('studio.audit_field_allow_indexing', 'indexation');
    case 'fontFamily':
      return t('studio.audit_field_font_family', 'police');
    case 'supportUrl':
      return t('studio.audit_field_support_url', 'support');
    default:
      return field;
  }
}

export function describeAuditEntry(entry: StudioMediaAuditEntry): {
  summary: string;
  detail?: string;
} {
  const md = entry.metadata ?? {};
  const fields = Array.isArray(md.fields) ? md.fields.map(String) : [];
  const fieldLabels = fields.map(auditFieldLabel).join(', ');
  const rawTitle = auditString(md, 'title');
  const title = rawTitle || t('studio.audit_untitled', 'sans titre');
  switch (entry.action) {
    case 'media.created':
      return { summary: t('studio.audit_media_created', 'a créé le média') };
    case 'media.settings_updated':
      return {
        summary: t('studio.audit_settings_updated', 'a modifié les réglages du média'),
        detail: fieldLabels || undefined,
      };
    case 'media.article_created':
      return {
        summary: t('studio.audit_article_created', 'a créé l’article « {title} »', { title }),
      };
    case 'media.article_updated':
      return {
        summary: t('studio.audit_article_updated', 'a modifié l’article « {title} »', { title }),
        detail: fieldLabels || undefined,
      };
    case 'media.article_deleted':
      return {
        summary: t('studio.audit_article_deleted', 'a supprimé l’article « {title} »', { title }),
      };
    case 'media.article_published':
      return {
        summary: t('studio.audit_article_published', 'a publié l’article « {title} »', { title }),
      };
    case 'media.article_unpublished':
      return {
        summary: t('studio.audit_article_unpublished', 'a dépublié l’article « {title} »', {
          title,
        }),
      };
    case 'media.article_scheduled': {
      const at = auditString(md, 'scheduledAt');
      return {
        summary: t('studio.audit_article_scheduled', 'a programmé l’article « {title} »', {
          title,
        }),
        detail: at ? formatMediaDateTime(at) : undefined,
      };
    }
    case 'media.article_schedule_cancelled':
      return {
        summary: t(
          'studio.audit_article_schedule_cancelled',
          'a annulé la programmation de l’article « {title} »',
          { title }
        ),
      };
    case 'media.article_draft_discarded':
      return {
        summary: t(
          'studio.audit_article_draft_discarded',
          'a abandonné le brouillon de « {title} »',
          { title }
        ),
      };
    case 'media.article_approved': {
      const comment = auditString(md, 'comment');
      return {
        summary: t('studio.audit_article_approved', 'a approuvé l’article « {title} »', { title }),
        detail: comment || undefined,
      };
    }
    case 'media.article_rejected': {
      const comment = auditString(md, 'comment');
      return {
        summary: t('studio.audit_article_rejected', 'a rejeté l’article « {title} »', { title }),
        detail: comment || undefined,
      };
    }
    case 'media.article_transferred_out': {
      const to = auditString(md, 'toPublisherName');
      return {
        summary: t('studio.audit_article_transferred_out', 'a transféré l’article « {title} »', {
          title,
        }),
        detail: to ? t('studio.audit_towards', 'vers {name}', { name: to }) : undefined,
      };
    }
    case 'media.article_transferred_in': {
      const from = auditString(md, 'fromPublisherName');
      return {
        summary: t('studio.audit_article_transferred_in', 'a reçu l’article « {title} »', {
          title,
        }),
        detail: from ? t('studio.audit_from', 'depuis {name}', { name: from }) : undefined,
      };
    }
    case 'member.role_changed': {
      const role = auditString(md, 'role');
      return {
        summary: t('studio.audit_member_role_changed', 'a changé le rôle d’un membre'),
        detail: role ? roleLabel(role) : undefined,
      };
    }
    case 'member.permissions_changed':
      return {
        summary: t(
          'studio.audit_member_permissions_changed',
          'a modifié les permissions d’un membre'
        ),
      };
    case 'member.invited_pending': {
      const username = auditString(md, 'username');
      return {
        summary: t('studio.audit_member_invited', 'a invité @{username}', { username }),
        detail: auditString(md, 'role') ? roleLabel(auditString(md, 'role')) : undefined,
      };
    }
    case 'member.invitation_accepted': {
      const role = auditString(md, 'role');
      return {
        summary: t('studio.audit_member_joined', 'a rejoint le média'),
        detail: role ? roleLabel(role) : undefined,
      };
    }
    case 'member.removed':
      return { summary: t('studio.audit_member_removed', 'a retiré un membre du média') };
    case 'media.invite_link_created':
      return { summary: t('studio.audit_invite_link_created', 'a généré un lien d’invitation') };
    case 'media.invite_link_revoked':
      return { summary: t('studio.audit_invite_link_revoked', 'a révoqué un lien d’invitation') };
    case 'api_key.created':
      return { summary: t('studio.audit_api_key_created', 'a créé une clé API') };
    case 'api_key.updated':
      return { summary: t('studio.audit_api_key_updated', 'a modifié une clé API') };
    case 'api_key.rotated':
      return { summary: t('studio.audit_api_key_rotated', 'a régénéré une clé API') };
    case 'api_key.revoked':
      return { summary: t('studio.audit_api_key_revoked', 'a révoqué une clé API') };
    default:
      return { summary: entry.action };
  }
}

export function inviteLinkStatus(
  link: Pick<StudioMediaInviteLink, 'isRevoked' | 'expiresAt' | 'maxUses' | 'usedCount'>
): { label: string; tone: 'success' | 'neutral' | 'danger' } {
  if (link.isRevoked) return { label: t('studio.media_link_revoked', 'Révoqué'), tone: 'danger' };
  if (link.expiresAt && new Date(link.expiresAt).getTime() < Date.now()) {
    return { label: t('studio.media_link_expired', 'Expiré'), tone: 'neutral' };
  }
  if (link.maxUses > 0 && link.usedCount >= link.maxUses) {
    return { label: t('studio.media_link_exhausted', 'Épuisé'), tone: 'neutral' };
  }
  return { label: t('studio.media_link_active', 'Actif'), tone: 'success' };
}

export function inviteLinkUrl(link: StudioMediaInviteLink): string {
  const host = platformHostname() ?? 'qoe.fi';
  return `https://${host}/media/join?token=${encodeURIComponent(link.token)}`;
}

// ─── Coquille d'écran ────────────────────────────────────────────────
