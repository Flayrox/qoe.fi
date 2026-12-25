// =====================================================================
// 👥 StudioMediaAdminScreen — équipe, invitations, clés API et audit média
// =====================================================================
// Réutilise Strictement les endpoints média du Studio web :
//   GET /v1/media/{id} · /audit · /links · /api-keys
//   POST /v1/media/{id}/invites · /join · /links · /links/{id}/revoke
//   PATCH/DELETE /v1/media/{id}/members/{userId}[/permissions]
//   POST/PATCH/DELETE /v1/media/{id}/api-keys[/{keyId}[/rotate]]
//   GET/POST /v1/media/invites/pending · /invites/link/{token}[/join]
// Aucune règle d'autorisation n'est recalculée pour écrire : le serveur
// reste l'autorité (garde N1/N2 et permissions média).
// =====================================================================

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { Crown, Eye, PenLine, Shield } from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { formatStudioDateOrDash, formatStudioDateTimeOrDash } from './studio-format';
import { StudioScreenShell } from './studio-shell';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeFilterChip,
  NativeInlineMessage,
  NativeListSeparator,
  NativeLoadingState,
  NativeRoleBadge,
  NativeSearchPill,
  NativeSheet,
  NativeText,
  NativeTextField,
  NativeToggleRow,
  NativeUserHandle,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { roleForBadge } from '@/features/studio/studio-workspace-meta';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { platformHostname } from '@/lib/links';
import type {
  StudioMediaApiKey,
  StudioMediaAuditEntry,
  StudioMediaDetail,
  StudioMediaDetailResponse,
  StudioMediaInviteLink,
  StudioMediaMember,
  StudioPendingMediaInvite,
} from '@qoe/sdk/mobile';

// ─── Rôles & permissions (miroir de @qoe/auth/media + permissions Go) ──

const ALL_MEDIA_PERMISSIONS = [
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

const ROLE_DEFAULT_PERMS: Record<string, string[]> = {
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

const ASSIGNABLE_ROLES = ['editor', 'writer', 'viewer'] as const;
type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

const ROLE_ICONS = {
  owner: Crown,
  editor: Shield,
  writer: PenLine,
  viewer: Eye,
} as const;

function roleLabel(role: string): string {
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

function roleTone(role: string): 'brand' | 'info' | 'neutral' | 'outline' {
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

function permissionLabel(permission: string): string {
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
function effectivePermissions(member: Pick<StudioMediaMember, 'role' | 'permissions'>): string[] {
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

function memberDisplayName(member: StudioMediaMember): string {
  return (
    member.user.name || member.user.username || t('studio.media_member_unknown', 'Membre sans nom')
  );
}

function formatMediaDate(value?: string | null): string {
  return formatStudioDateOrDash(value);
}

function formatMediaDateTime(value?: string | null): string {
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

function describeAuditEntry(entry: StudioMediaAuditEntry): { summary: string; detail?: string } {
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

function inviteLinkStatus(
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

function inviteLinkUrl(link: StudioMediaInviteLink): string {
  const host = platformHostname() ?? 'qoe.fi';
  return `https://${host}/media/join?token=${encodeURIComponent(link.token)}`;
}

// ─── Coquille d'écran ────────────────────────────────────────────────

function StudioShell({ children }: { children: ReactNode }) {
  return (
    <StudioScreenShell
      title={t('studio.media_admin_title', 'Équipe & accès')}
      subtitle={t('studio.media_admin_subtitle', 'Gestion du média')}
    >
      {children}
    </StudioScreenShell>
  );
}

// ─── Invitations reçues (toujours accessibles, même hors média) ──────

function PendingInvitesCard({
  workspaceType,
  mediaId,
  onRefreshWorkspaces,
}: {
  workspaceType: string;
  mediaId: string | null;
  onRefreshWorkspaces: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'pending'],
    queryFn: async () => {
      const res = await apiClient.listPendingMediaInvites();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    staleTime: 15_000,
  });

  const items = pendingQuery.data?.items ?? [];

  async function acceptInvite(invite: StudioPendingMediaInvite) {
    if (acceptingId) return;
    setAcceptingId(invite.mediaId);
    setError(null);
    try {
      const res = await apiClient.acceptMediaInvite(invite.mediaId);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(
        t('studio.media_invite_accepted', 'Invitation acceptée : bienvenue dans {name}.', {
          name: invite.mediaName || t('studio.media_invite_default_name', 'le média'),
        }),
        'success'
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'pending'] }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'workspaces'] }),
        onRefreshWorkspaces(),
      ]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_accept_error', 'Acceptation impossible.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setAcceptingId(null);
    }
  }

  if (pendingQuery.isPending) {
    if (!pendingQuery.isFetching) return null;
    if (workspaceType !== 'MEDIA' || !mediaId) {
      return (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeLoadingState
            inline
            label={t('studio.media_invites_loading', 'Chargement des invitations…')}
          />
        </NativeCard>
      );
    }
    return null;
  }

  if (pendingQuery.isError) {
    return (
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeErrorState
          variant="inline"
          message={t('studio.media_invites_error', 'Impossible de charger vos invitations reçues.')}
          onRetry={() => void pendingQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      </NativeCard>
    );
  }

  if (items.length === 0) return null;

  return (
    <NativeCard variant="outlined" padding="md" style={styles.card}>
      <NativeText variant="heading">
        {t('studio.media_pending_invites_title', 'Invitations reçues')}
      </NativeText>
      <NativeText variant="footnote" tone="secondary">
        {t(
          'studio.media_pending_invites_help',
          'Vous avez été invité à rejoindre une équipe média. Acceptez l’invitation pour accéder à son studio.'
        )}
      </NativeText>
      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
      {items.map((invite, index) => (
        <View key={invite.mediaId}>
          {index > 0 ? <NativeListSeparator /> : null}
          <View style={styles.inviteRow}>
            <View style={styles.flex}>
              <NativeText variant="callout">{invite.mediaName}</NativeText>
              <NativeText variant="caption" tone="secondary">
                {t(
                  'studio.media_pending_invite_meta',
                  'Rôle : {role} · Invité par {name} · {date}',
                  {
                    role: roleLabel(invite.role),
                    name:
                      invite.inviterName ||
                      t('studio.media_pending_invite_unknown_inviter', 'un membre'),
                    date: formatMediaDate(invite.invitedAt),
                  }
                )}
              </NativeText>
            </View>
            <NativeButton
              label={t('studio.media_invite_accept', 'Accepter')}
              size="sm"
              loading={acceptingId === invite.mediaId}
              disabled={acceptingId !== null}
              onPress={() => void acceptInvite(invite)}
            />
          </View>
        </View>
      ))}
    </NativeCard>
  );
}

// ─── Onglet Équipe ───────────────────────────────────────────────────

function TeamTab({
  mediaId,
  detail,
  canManageMembers,
  myUserId,
  onChanged,
}: {
  mediaId: string;
  detail: StudioMediaDetail;
  canManageMembers: boolean;
  myUserId: string | null;
  onChanged: () => Promise<void>;
}) {
  const { palette } = useNativeTheme();
  const [roleTarget, setRoleTarget] = useState<StudioMediaMember | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permTargetId, setPermTargetId] = useState<string | null>(null);
  const [permDraft, setPermDraft] = useState<string[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const activeMembers = useMemo(
    () => detail.members.filter((member) => member.status === 'active'),
    [detail.members]
  );

  async function changeRole(member: StudioMediaMember, role: AssignableRole) {
    if (busyId) return;
    setBusyId(member.user.id);
    setError(null);
    try {
      const res = await apiClient.updateMediaMemberRole(mediaId, member.user.id, role);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_role_updated', 'Rôle mis à jour.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_role_update_error', 'Échec de la mise à jour du rôle.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  function confirmRemove(member: StudioMediaMember) {
    const name = memberDisplayName(member);
    Alert.alert(
      t('studio.media_remove_member_title', 'Retirer {name} du média ?', { name }),
      t(
        'studio.media_remove_member_message',
        'Ce membre perdra immédiatement l’accès au média et à ses contenus.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_remove_member', 'Retirer'),
          style: 'destructive',
          onPress: () => void removeMember(member),
        },
      ]
    );
  }

  async function removeMember(member: StudioMediaMember) {
    if (busyId) return;
    setBusyId(member.user.id);
    setError(null);
    try {
      const res = await apiClient.removeMediaMember(mediaId, member.user.id);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      if (permTargetId === member.user.id) setPermTargetId(null);
      playHaptic('Success');
      Toast.show(t('studio.media_member_removed', 'Membre retiré du média.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_remove_member_error', 'Retrait impossible.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  function openPermissions(member: StudioMediaMember) {
    if (permTargetId === member.user.id) {
      setPermTargetId(null);
      return;
    }
    setPermTargetId(member.user.id);
    setPermDraft(effectivePermissions(member));
  }

  async function savePermissions(member: StudioMediaMember) {
    if (savingPerms) return;
    setSavingPerms(true);
    setError(null);
    const base = ROLE_DEFAULT_PERMS[member.role] ?? [];
    const overrides = ALL_MEDIA_PERMISSIONS.flatMap((permission) => {
      const desired = permDraft.includes(permission);
      const baseHas = base.includes(permission);
      if (desired === baseHas) return [];
      return [desired ? permission : `-${permission}`];
    });
    try {
      const res = await apiClient.updateMediaMemberPermissions(mediaId, member.user.id, overrides);
      if (!res.ok) {
        setError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_permissions_updated', 'Permissions mises à jour.'), 'success');
      setPermTargetId(null);
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_permissions_update_error', 'Mise à jour des permissions impossible.');
      setError(message);
      Toast.show(message, 'error');
    } finally {
      setSavingPerms(false);
    }
  }

  return (
    <>
      {error ? <NativeInlineMessage message={error} tone="danger" /> : null}
      {activeMembers.length === 0 ? (
        <NativeEmptyState
          title={t('studio.media_team_empty_title', 'Aucun membre actif')}
          message={t(
            'studio.media_team_empty_message',
            'Invitez des collaborateurs par leur nom d’utilisateur depuis l’onglet Invitations.'
          )}
        />
      ) : (
        activeMembers.map((member) => {
          const perms = effectivePermissions(member);
          const isOwner = member.role === 'owner';
          const isSelf = Boolean(myUserId && member.user.id === myUserId);
          const permOpen = permTargetId === member.user.id;
          return (
            <NativeCard key={member.id} variant="outlined" padding="md" style={styles.card}>
              <View style={styles.memberHeader}>
                <NativeAvatar
                  user={{
                    id: member.user.id,
                    name: memberDisplayName(member),
                    username: member.user.username ?? null,
                    logoUrl: member.user.logoUrl ?? null,
                  }}
                  size="sm"
                />
                <View style={styles.flex}>
                  <View style={styles.nameLine}>
                    <NativeUserHandle
                      user={{
                        id: member.user.id,
                        name: memberDisplayName(member),
                        username: member.user.username ?? null,
                      }}
                      size="sm"
                      handle="inline"
                    />
                    {isSelf ? (
                      <NativeBadge label={t('studio.media_member_you', 'Vous')} tone="outline" />
                    ) : null}
                  </View>
                </View>
                {roleForBadge(member.role) ? (
                  <NativeRoleBadge
                    role={roleForBadge(member.role)!}
                    label={roleLabel(member.role)}
                  />
                ) : (
                  <NativeBadge label={roleLabel(member.role)} tone={roleTone(member.role)} />
                )}
              </View>

              <NativeText variant="caption" tone="secondary">
                {t('studio.media_member_joined', 'Arrivé le {date}', {
                  date: formatMediaDate(member.joinedAt),
                })}
              </NativeText>
              <NativeText variant="caption" tone="secondary">
                {t('studio.media_member_permissions', 'Permissions : {permissions}', {
                  permissions:
                    perms.length > 0
                      ? perms.map(permissionLabel).join(', ')
                      : t('studio.media_member_no_permissions', 'aucune'),
                })}
              </NativeText>

              {canManageMembers && !isOwner ? (
                <View style={styles.rowWrap}>
                  <NativeButton
                    label={t('studio.media_change_role', 'Changer le rôle')}
                    size="sm"
                    variant="secondary"
                    disabled={busyId !== null || savingPerms}
                    onPress={() => setRoleTarget(member)}
                  />
                  <NativeButton
                    label={t('studio.media_permissions_button', 'Permissions fines')}
                    size="sm"
                    variant="ghost"
                    disabled={busyId !== null || savingPerms}
                    onPress={() => openPermissions(member)}
                  />
                  <NativeButton
                    label={t('studio.media_remove_member', 'Retirer')}
                    size="sm"
                    variant="ghost"
                    loading={busyId === member.user.id}
                    disabled={busyId !== null || savingPerms}
                    onPress={() => confirmRemove(member)}
                  />
                </View>
              ) : isOwner ? (
                <NativeText variant="caption" tone="tertiary">
                  {t(
                    'studio.media_owner_locked',
                    'Le propriétaire ne peut pas être retiré ni rétrogradé depuis cet écran.'
                  )}
                </NativeText>
              ) : null}

              {permOpen ? (
                <View style={[styles.permPanel, { borderTopColor: palette.border }]}>
                  <NativeText variant="callout">
                    {t('studio.media_permissions_title', 'Permissions fines')}
                  </NativeText>
                  <NativeText variant="caption" tone="secondary">
                    {t(
                      'studio.media_permissions_help',
                      'Ajustez les droits de ce membre. Les écarts par rapport au rôle sont enregistrés côté serveur.'
                    )}
                  </NativeText>
                  {ALL_MEDIA_PERMISSIONS.map((permission) => (
                    <NativeToggleRow
                      key={permission}
                      label={permissionLabel(permission)}
                      value={permDraft.includes(permission)}
                      onValueChange={(next) => {
                        setPermDraft((current) =>
                          next
                            ? [...new Set([...current, permission])]
                            : current.filter((item) => item !== permission)
                        );
                      }}
                      disabled={savingPerms}
                    />
                  ))}
                  <View style={styles.rowWrap}>
                    <NativeButton
                      label={t('studio.media_permissions_save', 'Enregistrer les permissions')}
                      size="sm"
                      loading={savingPerms}
                      disabled={savingPerms || busyId !== null}
                      onPress={() => void savePermissions(member)}
                    />
                    <NativeButton
                      label={t('common.cancel', 'Annuler')}
                      size="sm"
                      variant="ghost"
                      disabled={savingPerms}
                      onPress={() => setPermTargetId(null)}
                    />
                  </View>
                </View>
              ) : null}
            </NativeCard>
          );
        })
      )}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="callout">
          {t('studio.media_role_guide_title', 'Ce que chaque rôle peut faire')}
        </NativeText>
        {ASSIGNABLE_ROLES.map((role) => (
          <View key={role} style={styles.roleGuideRow}>
            <NativeBadge label={roleLabel(role)} tone={roleTone(role)} />
            <NativeText variant="caption" tone="secondary" style={styles.flex}>
              {(ROLE_DEFAULT_PERMS[role] ?? []).length > 0
                ? (ROLE_DEFAULT_PERMS[role] ?? []).map(permissionLabel).join(' · ')
                : t('studio.media_role_viewer_none', 'Lecture seule du média')}
            </NativeText>
          </View>
        ))}
      </NativeCard>

      <NativeSheet
        visible={Boolean(roleTarget)}
        title={
          roleTarget
            ? t('studio.media_change_role_title', 'Rôle de {name}', {
                name: memberDisplayName(roleTarget),
              })
            : undefined
        }
        onClose={() => setRoleTarget(null)}
        cancelLabel={t('common.cancel', 'Annuler')}
        closeAccessibilityLabel={t('common.close', 'Fermer')}
        showCancel
        groups={[
          {
            items: ASSIGNABLE_ROLES.map((role) => ({
              key: role,
              label: roleLabel(role),
              icon: ROLE_ICONS[role],
              onPress: () => {
                const target = roleTarget;
                setRoleTarget(null);
                if (target) void changeRole(target, role);
              },
            })),
          },
        ]}
      />
    </>
  );
}

// ─── Onglet Invitations ──────────────────────────────────────────────

function InvitesTab({
  mediaId,
  detail,
  canManageMembers,
  onChanged,
}: {
  mediaId: string;
  detail: StudioMediaDetail;
  canManageMembers: boolean;
  onChanged: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [inviteRole, setInviteRole] = useState<AssignableRole>('writer');
  const [inviting, setInviting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  const [linkRole, setLinkRole] = useState<AssignableRole>('writer');
  const [linkExpiresIn, setLinkExpiresIn] = useState(24);
  const [linkMaxUses, setLinkMaxUses] = useState(1);
  const [creatingLink, setCreatingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);

  const pendingMembers = useMemo(
    () => detail.members.filter((member) => member.status !== 'active'),
    [detail.members]
  );

  const linksQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'links', mediaId],
    enabled: canManageMembers,
    queryFn: async () => {
      const res = await apiClient.listMediaInviteLinks(mediaId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });
  const links = linksQuery.data?.links ?? [];

  async function sendInvite() {
    if (inviting || !canManageMembers) return;
    const clean = username.trim().replace(/^@/, '');
    if (!clean) {
      setFormError(t('studio.media_invite_username_required', 'Entrez un nom d’utilisateur.'));
      return;
    }
    setInviting(true);
    setFormError(null);
    setActionError(null);
    try {
      const res = await apiClient.inviteMediaMember(mediaId, clean, inviteRole);
      if (!res.ok) {
        setFormError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(
        res.data.alreadyMember
          ? t('studio.media_invite_role_updated', 'Rôle du membre mis à jour.')
          : t('studio.media_invite_sent', 'Invitation envoyée.'),
        'success'
      );
      setUsername('');
      await Promise.all([
        onChanged(),
        queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'audit', mediaId] }),
      ]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_error', 'Envoi de l’invitation impossible.');
      setFormError(message);
      Toast.show(message, 'error');
    } finally {
      setInviting(false);
    }
  }

  async function resendInvite(member: StudioMediaMember) {
    if (busyMemberId) return;
    const targetUsername = member.user.username;
    if (!targetUsername) {
      setActionError(
        t(
          'studio.media_invite_resend_no_username',
          'Ce compte n’a pas de nom d’utilisateur à réinviter.'
        )
      );
      return;
    }
    setBusyMemberId(member.user.id);
    setActionError(null);
    try {
      const res = await apiClient.inviteMediaMember(mediaId, targetUsername, member.role);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_invite_resent', 'Invitation renvoyée.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_resend_error', 'Renvoi impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyMemberId(null);
    }
  }

  function confirmRevokeInvite(member: StudioMediaMember) {
    const name = memberDisplayName(member);
    Alert.alert(
      t('studio.media_invite_revoke_title', 'Révoquer l’invitation de {name} ?', { name }),
      t(
        'studio.media_invite_revoke_message',
        'L’invitation sera annulée et ce compte ne pourra plus rejoindre le média avec cette invitation.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_invite_revoke', 'Révoquer'),
          style: 'destructive',
          onPress: () => void revokeInvite(member),
        },
      ]
    );
  }

  async function revokeInvite(member: StudioMediaMember) {
    if (busyMemberId) return;
    setBusyMemberId(member.user.id);
    setActionError(null);
    try {
      const res = await apiClient.removeMediaMember(mediaId, member.user.id);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_invite_revoked', 'Invitation révoquée.'), 'success');
      await onChanged();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_invite_revoke_error', 'Révocation impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyMemberId(null);
    }
  }

  async function createLink() {
    if (creatingLink || !canManageMembers) return;
    setCreatingLink(true);
    setLinkError(null);
    try {
      const res = await apiClient.createMediaInviteLink(mediaId, {
        role: linkRole,
        expiresInHours: linkExpiresIn,
        maxUses: linkMaxUses,
      });
      if (!res.ok) {
        setLinkError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_link_created', 'Lien d’invitation généré.'), 'success');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['studio', 'media-admin', 'links', mediaId],
        }),
        onChanged(),
      ]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_link_create_error', 'Création du lien impossible.');
      setLinkError(message);
      Toast.show(message, 'error');
    } finally {
      setCreatingLink(false);
    }
  }

  async function copyLink(link: StudioMediaInviteLink) {
    const copied = await copyText(inviteLinkUrl(link));
    playHaptic('Light');
    Toast.show(
      copied
        ? t('studio.media_link_copied', 'Lien copié dans le presse-papiers.')
        : t('studio.media_link_shared', 'Lien prêt à être partagé.'),
      'success'
    );
  }

  function confirmRevokeLink(link: StudioMediaInviteLink) {
    Alert.alert(
      t('studio.media_link_revoke_title', 'Révoquer ce lien d’invitation ?'),
      t(
        'studio.media_link_revoke_message',
        'Toute personne qui possède ce lien ne pourra plus rejoindre le média.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_link_revoke', 'Révoquer le lien'),
          style: 'destructive',
          onPress: () => void revokeLink(link),
        },
      ]
    );
  }

  async function revokeLink(link: StudioMediaInviteLink) {
    if (busyLinkId) return;
    setBusyLinkId(link.id);
    setLinkError(null);
    try {
      const res = await apiClient.revokeMediaInviteLink(mediaId, link.id);
      if (!res.ok) {
        setLinkError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_link_revoked_toast', 'Lien d’invitation révoqué.'), 'success');
      await queryClient.invalidateQueries({
        queryKey: ['studio', 'media-admin', 'links', mediaId],
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_link_revoke_error', 'Révocation impossible.');
      setLinkError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyLinkId(null);
    }
  }

  return (
    <>
      {actionError ? <NativeInlineMessage message={actionError} tone="danger" /> : null}

      {canManageMembers ? (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeText variant="heading">
            {t('studio.media_invite_new_title', 'Inviter un collaborateur')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {t(
              'studio.media_invite_new_help',
              'Recherchez un compte par son @nom d’utilisateur public. Aucun e-mail n’est requis.'
            )}
          </NativeText>
          <NativeTextField
            label={t('studio.media_invite_username', 'Nom d’utilisateur')}
            value={username}
            onChangeText={(value) => {
              setUsername(value);
              setFormError(null);
            }}
            placeholder="@alice"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!inviting}
            error={formError}
            accessibilityLabel={t('studio.media_invite_username', 'Nom d’utilisateur')}
          />
          <NativeText variant="caption" tone="secondary">
            {t('studio.media_invite_role_label', 'Rôle à accorder')}
          </NativeText>
          <View style={styles.rowWrap}>
            {ASSIGNABLE_ROLES.map((role) => (
              <NativeButton
                key={role}
                label={roleLabel(role)}
                size="sm"
                variant={inviteRole === role ? 'primary' : 'outline'}
                disabled={inviting}
                onPress={() => setInviteRole(role)}
              />
            ))}
          </View>
          <NativeButton
            label={t('studio.media_invite_send', 'Envoyer l’invitation')}
            loading={inviting}
            disabled={inviting || !username.trim()}
            onPress={() => void sendInvite()}
            fullWidth
          />
        </NativeCard>
      ) : (
        <NativeInlineMessage
          message={t(
            'studio.media_members_restricted',
            'Seuls les membres autorisés à gérer l’équipe peuvent inviter ou modifier les rôles.'
          )}
        />
      )}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
          {t('studio.media_pending_members_title', 'Invitations en attente')}
        </NativeText>
        {pendingMembers.length === 0 ? (
          <NativeText variant="footnote" tone="secondary">
            {t('studio.media_pending_members_empty', 'Aucune invitation en attente.')}
          </NativeText>
        ) : (
          pendingMembers.map((member, index) => (
            <View key={member.id}>
              {index > 0 ? <NativeListSeparator /> : null}
              <View style={styles.pendingMemberRow}>
                <View style={styles.flex}>
                  <NativeText variant="callout">{memberDisplayName(member)}</NativeText>
                  <NativeText variant="caption" tone="secondary">
                    {member.user.username
                      ? t('studio.media_username_handle', '@{username}', {
                          username: member.user.username,
                        })
                      : t('studio.media_member_unknown_handle', 'Sans identifiant public')}
                  </NativeText>
                  <View style={styles.inlineBadges}>
                    <NativeBadge label={roleLabel(member.role)} tone={roleTone(member.role)} />
                    <NativeBadge
                      label={t('studio.media_invite_status_pending', 'En attente')}
                      tone="warning"
                    />
                  </View>
                  <NativeText variant="caption" tone="tertiary">
                    {t('studio.media_invite_sent_on', 'Invité le {date}', {
                      date: formatMediaDate(member.joinedAt),
                    })}
                  </NativeText>
                </View>
                {canManageMembers ? (
                  <View style={styles.pendingActions}>
                    <NativeButton
                      label={t('studio.media_invite_resend', 'Renvoyer')}
                      size="sm"
                      variant="secondary"
                      loading={busyMemberId === member.user.id}
                      disabled={busyMemberId !== null}
                      onPress={() => void resendInvite(member)}
                    />
                    <NativeButton
                      label={t('studio.media_invite_revoke', 'Révoquer')}
                      size="sm"
                      variant="ghost"
                      disabled={busyMemberId !== null}
                      onPress={() => confirmRevokeInvite(member)}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          ))
        )}
      </NativeCard>

      {canManageMembers ? (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeText variant="heading">
            {t('studio.media_link_section_title', 'Liens d’invitation d’équipe')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {t(
              'studio.media_link_section_help',
              'Un lien accorde automatiquement un rôle. Choisissez sa durée de validité et son nombre d’utilisations.'
            )}
          </NativeText>

          <NativeText variant="caption" tone="secondary">
            {t('studio.media_link_role_label', 'Rôle accordé')}
          </NativeText>
          <View style={styles.rowWrap}>
            {ASSIGNABLE_ROLES.map((role) => (
              <NativeButton
                key={role}
                label={roleLabel(role)}
                size="sm"
                variant={linkRole === role ? 'primary' : 'outline'}
                disabled={creatingLink}
                onPress={() => setLinkRole(role)}
              />
            ))}
          </View>

          <NativeText variant="caption" tone="secondary">
            {t('studio.media_link_duration_label', 'Durée de validité')}
          </NativeText>
          <View style={styles.rowWrap}>
            {[
              { hours: 24, label: t('studio.media_link_duration_24h', '24 heures') },
              { hours: 168, label: t('studio.media_link_duration_7d', '7 jours') },
              { hours: 720, label: t('studio.media_link_duration_30d', '30 jours') },
              { hours: 0, label: t('studio.media_link_duration_forever', 'Permanent') },
            ].map((option) => (
              <NativeButton
                key={option.hours}
                label={option.label}
                size="sm"
                variant={linkExpiresIn === option.hours ? 'primary' : 'outline'}
                disabled={creatingLink}
                onPress={() => setLinkExpiresIn(option.hours)}
              />
            ))}
          </View>

          <NativeText variant="caption" tone="secondary">
            {t('studio.media_link_uses_label', 'Utilisations max')}
          </NativeText>
          <View style={styles.rowWrap}>
            {[
              { uses: 1, label: t('studio.media_link_uses_1', '1 seule fois') },
              { uses: 5, label: t('studio.media_link_uses_5', '5 utilisations') },
              { uses: 10, label: t('studio.media_link_uses_10', '10 utilisations') },
              { uses: 0, label: t('studio.media_link_uses_unlimited', 'Illimité') },
            ].map((option) => (
              <NativeButton
                key={option.uses}
                label={option.label}
                size="sm"
                variant={linkMaxUses === option.uses ? 'primary' : 'outline'}
                disabled={creatingLink}
                onPress={() => setLinkMaxUses(option.uses)}
              />
            ))}
          </View>

          {linkError ? <NativeInlineMessage message={linkError} tone="danger" /> : null}
          <NativeButton
            label={t('studio.media_link_create', 'Générer le lien d’invitation')}
            loading={creatingLink}
            disabled={creatingLink}
            onPress={() => void createLink()}
            fullWidth
          />

          <NativeText variant="callout" style={styles.subheading}>
            {t('studio.media_links_existing_title', 'Liens du média')}
          </NativeText>
          {linksQuery.isPending ? (
            <NativeLoadingState
              inline
              label={t('studio.media_links_loading', 'Chargement des liens…')}
            />
          ) : linksQuery.isError ? (
            <NativeErrorState
              variant="inline"
              message={
                linksQuery.error instanceof Error
                  ? linksQuery.error.message
                  : t('studio.media_links_error', 'Impossible de charger les liens d’invitation.')
              }
              onRetry={() => void linksQuery.refetch()}
              retryLabel={t('studio.retry', 'Réessayer')}
            />
          ) : links.length === 0 ? (
            <NativeText variant="footnote" tone="secondary">
              {t('studio.media_links_empty', 'Aucun lien d’invitation généré pour ce média.')}
            </NativeText>
          ) : (
            links.map((link, index) => {
              const status = inviteLinkStatus(link);
              return (
                <View key={link.id}>
                  {index > 0 ? <NativeListSeparator /> : null}
                  <View style={styles.linkRow}>
                    <View style={styles.flex}>
                      <View style={styles.inlineBadges}>
                        <NativeBadge label={roleLabel(link.role)} tone={roleTone(link.role)} />
                        <NativeBadge label={status.label} tone={status.tone} />
                      </View>
                      <NativeText variant="caption" tone="secondary">
                        {t('studio.media_link_uses_count', 'Utilisations : {used} / {max}', {
                          used: String(link.usedCount),
                          max: link.maxUses > 0 ? String(link.maxUses) : '∞',
                        })}
                      </NativeText>
                      <NativeText variant="caption" tone="tertiary">
                        {link.expiresAt
                          ? t('studio.media_link_expires_on', 'Expire le {date}', {
                              date: formatMediaDate(link.expiresAt),
                            })
                          : t('studio.media_link_no_expiry', 'Sans expiration')}
                      </NativeText>
                    </View>
                    <View style={styles.pendingActions}>
                      <NativeButton
                        label={t('studio.media_link_copy', 'Copier')}
                        size="sm"
                        variant="secondary"
                        disabled={status.tone !== 'success'}
                        onPress={() => void copyLink(link)}
                      />
                      {!link.isRevoked ? (
                        <NativeButton
                          label={t('studio.media_link_revoke_short', 'Révoquer')}
                          size="sm"
                          variant="ghost"
                          loading={busyLinkId === link.id}
                          disabled={busyLinkId !== null}
                          onPress={() => confirmRevokeLink(link)}
                        />
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </NativeCard>
      ) : null}
    </>
  );
}

// ─── Onglet Clés API ─────────────────────────────────────────────────

const API_SCOPES = ['READ', 'WRITE', 'ANALYTICS'] as const;
type ApiScope = (typeof API_SCOPES)[number];

function scopeLabel(scope: string): string {
  switch (scope) {
    case 'READ':
      return t('studio.media_scope_read', 'Lecture des articles, profils et catégories publiques');
    case 'WRITE':
      return t('studio.media_scope_write', 'Création et publication de contenus au nom du média');
    case 'ANALYTICS':
      return t('studio.media_scope_analytics', 'Métriques de lecture et d’audience du média');
    default:
      return scope;
  }
}

function scopeTone(scope: string): 'info' | 'success' | 'brand' | 'neutral' {
  switch (scope) {
    case 'READ':
      return 'info';
    case 'WRITE':
      return 'success';
    case 'ANALYTICS':
      return 'brand';
    default:
      return 'neutral';
  }
}

function ApiKeysTab({
  mediaId,
  canManageApiKeys,
  onChanged,
}: {
  mediaId: string;
  canManageApiKeys: boolean;
  onChanged: () => Promise<void>;
}) {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiScope[]>(['READ', 'WRITE']);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [secretInfo, setSecretInfo] = useState<{
    secret: string;
    mode: 'created' | 'rotated';
    keyName: string;
  } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);

  const keysQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'keys', mediaId],
    enabled: canManageApiKeys,
    queryFn: async () => {
      const res = await apiClient.listMediaApiKeys(mediaId);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });
  const keys = keysQuery.data?.keys ?? [];

  async function refreshKeys() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'keys', mediaId] }),
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'audit', mediaId] }),
      onChanged(),
    ]);
  }

  async function createKey() {
    if (creating) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError(t('studio.media_key_name_required', 'Le nom de la clé est requis.'));
      return;
    }
    if (scopes.length === 0) {
      setFormError(t('studio.media_key_scopes_required', 'Sélectionnez au moins une portée.'));
      return;
    }
    setCreating(true);
    setFormError(null);
    setActionError(null);
    try {
      const res = await apiClient.createMediaApiKey(mediaId, cleanName, scopes);
      if (!res.ok) {
        setFormError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_created_toast', 'Clé API générée.'), 'success');
      setSecretInfo({ secret: res.data.secret, mode: 'created', keyName: res.data.name });
      setName('');
      setScopes(['READ', 'WRITE']);
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_create_error', 'Création de la clé impossible.');
      setFormError(message);
      Toast.show(message, 'error');
    } finally {
      setCreating(false);
    }
  }

  function toggleScope(scope: ApiScope) {
    setFormError(null);
    if (scopes.includes(scope)) {
      if (scopes.length === 1) {
        Toast.show(
          t('studio.media_key_one_scope', 'Une clé API doit comporter au moins une portée.'),
          'error'
        );
        return;
      }
      setScopes(scopes.filter((item) => item !== scope));
    } else {
      setScopes([...scopes, scope]);
    }
  }

  async function copySecret(secret: string) {
    const copied = await copyText(secret);
    playHaptic('Light');
    Toast.show(
      copied
        ? t('studio.media_key_secret_copied', 'Clé copiée dans le presse-papiers.')
        : t('studio.media_key_secret_shared', 'Clé prête à être copiée ou partagée.'),
      'success'
    );
  }

  async function rotateKey(key: StudioMediaApiKey) {
    if (busyKeyId) return;
    setBusyKeyId(key.id);
    setActionError(null);
    try {
      const res = await apiClient.rotateMediaApiKey(mediaId, key.id);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_rotated_toast', 'Clé API régénérée.'), 'success');
      setSecretInfo({ secret: res.data.secret, mode: 'rotated', keyName: res.data.name });
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_rotate_error', 'Rotation de la clé impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyKeyId(null);
    }
  }

  function confirmRotate(key: StudioMediaApiKey) {
    Alert.alert(
      t('studio.media_key_rotate_title', 'Faire tourner la clé « {name} » ?', { name: key.name }),
      t('studio.media_key_rotate_message', 'L’ancien secret cesse immédiatement de fonctionner.'),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_key_rotate', 'Faire tourner la clé'),
          style: 'destructive',
          onPress: () => void rotateKey(key),
        },
      ]
    );
  }

  async function renameKey(key: StudioMediaApiKey) {
    if (renaming) return;
    const cleanName = renameValue.trim();
    if (!cleanName) {
      Toast.show(t('studio.media_key_name_required', 'Le nom de la clé est requis.'), 'error');
      return;
    }
    setRenaming(true);
    setActionError(null);
    try {
      const res = await apiClient.updateMediaApiKey(mediaId, key.id, cleanName);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_renamed', 'Nom de la clé mis à jour.'), 'success');
      setRenamingId(null);
      setRenameValue('');
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_rename_error', 'Renommage impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setRenaming(false);
    }
  }

  function confirmRevoke(key: StudioMediaApiKey) {
    Alert.alert(
      t('studio.media_key_revoke_title', 'Révoquer la clé « {name} » ?', { name: key.name }),
      t(
        'studio.media_key_revoke_message',
        'Toute application qui utilise cette clé perdra immédiatement l’accès au média.'
      ),
      [
        { text: t('common.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.media_key_revoke', 'Révoquer la clé'),
          style: 'destructive',
          onPress: () => void revokeKey(key),
        },
      ]
    );
  }

  async function revokeKey(key: StudioMediaApiKey) {
    if (busyKeyId) return;
    setBusyKeyId(key.id);
    setActionError(null);
    try {
      const res = await apiClient.revokeMediaApiKey(mediaId, key.id);
      if (!res.ok) {
        setActionError(res.error);
        Toast.show(res.error, 'error');
        return;
      }
      playHaptic('Success');
      Toast.show(t('studio.media_key_revoked_toast', 'Clé API révoquée.'), 'success');
      if (renamingId === key.id) setRenamingId(null);
      await refreshKeys();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t('studio.media_key_revoke_error', 'Révocation impossible.');
      setActionError(message);
      Toast.show(message, 'error');
    } finally {
      setBusyKeyId(null);
    }
  }

  if (!canManageApiKeys) {
    return (
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeEmptyState
          compact
          title={t('studio.media_keys_restricted_title', 'Accès réservé')}
          message={t(
            'studio.media_keys_restricted_message',
            'La gestion des clés API demande la permission « Gérer les clés API ».'
          )}
        />
      </NativeCard>
    );
  }

  return (
    <>
      {secretInfo ? (
        <NativeCard variant="elevated" padding="md" style={styles.card}>
          <NativeText variant="heading">
            {secretInfo.mode === 'rotated'
              ? t('studio.media_key_rotated_title', 'Clé API régénérée')
              : t('studio.media_key_generated_title', 'Clé API générée')}
          </NativeText>
          <NativeText variant="footnote" tone="secondary">
            {secretInfo.mode === 'rotated'
              ? t(
                  'studio.media_key_rotated_help',
                  'L’ancien secret est désormais révoqué. Copiez cette nouvelle clé secrète maintenant : elle ne sera plus jamais réaffichée.'
                )
              : t(
                  'studio.media_key_generated_help',
                  'Copiez cette clé secrète dès maintenant. Pour des raisons de sécurité, elle ne sera plus jamais réaffichée.'
                )}
          </NativeText>
          <NativeText variant="callout">
            {t('studio.media_key_secret_name', 'Clé : {name}', { name: secretInfo.keyName })}
          </NativeText>
          <View style={[styles.secretBox, { backgroundColor: palette.surfaceElevated }]}>
            <NativeText variant="footnoteStrong" selectable style={styles.secretText}>
              {secretInfo.secret}
            </NativeText>
          </View>
          <NativeInlineMessage
            message={t(
              'studio.media_key_secret_warning',
              'Gardez cette clé confidentielle dans vos variables d’environnement serveur. Ne l’exposez jamais dans du code client ni sur un dépôt public.'
            )}
            tone="info"
          />
          <View style={styles.rowWrap}>
            <NativeButton
              label={t('studio.media_key_copy', 'Copier la clé')}
              size="sm"
              variant="secondary"
              onPress={() => void copySecret(secretInfo.secret)}
            />
            <NativeButton
              label={t('studio.media_key_secret_done', 'J’ai sauvegardé ma clé')}
              size="sm"
              onPress={() => setSecretInfo(null)}
            />
          </View>
        </NativeCard>
      ) : null}

      {actionError ? <NativeInlineMessage message={actionError} tone="danger" /> : null}

      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
          {t('studio.media_keys_create_title', 'Nouvelle clé API')}
        </NativeText>
        <NativeText variant="footnote" tone="secondary">
          {t(
            'studio.media_keys_create_help',
            'Ces clés agissent au nom du média. Choisissez uniquement les portées nécessaires (moindre privilège).'
          )}
        </NativeText>
        <NativeTextField
          label={t('studio.media_key_name', 'Nom de la clé')}
          value={name}
          onChangeText={(value) => {
            setName(value);
            setFormError(null);
          }}
          placeholder={t('studio.media_key_name_placeholder', 'Bot éditorial, import…')}
          maxLength={100}
          editable={!creating}
          error={formError}
          accessibilityLabel={t('studio.media_key_name', 'Nom de la clé')}
        />
        {API_SCOPES.map((scope) => (
          <NativeToggleRow
            key={scope}
            label={scope}
            description={scopeLabel(scope)}
            value={scopes.includes(scope)}
            onValueChange={() => toggleScope(scope)}
            disabled={creating}
          />
        ))}
        <NativeButton
          label={t('studio.media_key_create', 'Générer la clé API')}
          loading={creating}
          disabled={creating || keys.length >= 10}
          onPress={() => void createKey()}
          fullWidth
        />
        {keys.length >= 10 ? (
          <NativeText variant="caption" tone="secondary">
            {t('studio.media_key_limit', 'Limite de 10 clés API atteinte pour ce média.')}
          </NativeText>
        ) : null}
      </NativeCard>

      {keysQuery.isPending ? (
        <NativeLoadingState label={t('studio.media_keys_loading', 'Chargement des clés API…')} />
      ) : keysQuery.isError ? (
        <NativeErrorState
          message={
            keysQuery.error instanceof Error
              ? keysQuery.error.message
              : t('studio.media_keys_error', 'Impossible de charger les clés API.')
          }
          onRetry={() => void keysQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : keys.length === 0 ? (
        <NativeEmptyState
          title={t('studio.media_keys_empty_title', 'Aucune clé API active')}
          message={t(
            'studio.media_keys_empty_message',
            'Générez une première clé API pour connecter vos scripts d’import ou vos intégrations automatisées.'
          )}
        />
      ) : (
        keys.map((key) => (
          <NativeCard key={key.id} variant="outlined" padding="md" style={styles.card}>
            <View style={styles.memberHeader}>
              <View style={styles.flex}>
                <NativeText variant="callout">{key.name}</NativeText>
                <NativeText variant="caption" tone="secondary">
                  {`${key.keyPrefix}••••••••••••`}
                </NativeText>
              </View>
              <View style={styles.inlineBadges}>
                {(key.scopes ?? []).map((scope) => (
                  <NativeBadge key={scope} label={scope} tone={scopeTone(scope)} size="sm" />
                ))}
              </View>
            </View>
            <NativeText variant="caption" tone="secondary">
              {t('studio.media_key_created_meta', 'Créée le {date} par {name}', {
                date: formatMediaDate(key.createdAt),
                name:
                  key.createdByName ||
                  key.createdByUsername ||
                  t('studio.media_key_creator_member', 'un membre'),
              })}
            </NativeText>
            <NativeText variant="caption" tone="tertiary">
              {key.lastUsedAt
                ? t('studio.media_key_last_used', 'Dernière utilisation : {date}', {
                    date: formatMediaDateTime(key.lastUsedAt),
                  })
                : t('studio.media_key_never_used', 'Jamais utilisée')}
            </NativeText>

            {renamingId === key.id ? (
              <View style={styles.renamePanel}>
                <NativeTextField
                  label={t('studio.media_key_rename_label', 'Nouveau nom')}
                  value={renameValue}
                  onChangeText={setRenameValue}
                  maxLength={100}
                  editable={!renaming}
                  accessibilityLabel={t('studio.media_key_rename_label', 'Nouveau nom')}
                />
                <View style={styles.rowWrap}>
                  <NativeButton
                    label={t('common.save', 'Enregistrer')}
                    size="sm"
                    loading={renaming}
                    disabled={renaming}
                    onPress={() => void renameKey(key)}
                  />
                  <NativeButton
                    label={t('common.cancel', 'Annuler')}
                    size="sm"
                    variant="ghost"
                    disabled={renaming}
                    onPress={() => {
                      setRenamingId(null);
                      setRenameValue('');
                    }}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.rowWrap}>
                <NativeButton
                  label={t('studio.media_key_rename', 'Renommer')}
                  size="sm"
                  variant="secondary"
                  disabled={busyKeyId !== null || renaming}
                  onPress={() => {
                    setRenamingId(key.id);
                    setRenameValue(key.name);
                  }}
                />
                <NativeButton
                  label={t('studio.media_key_rotate_short', 'Faire tourner')}
                  size="sm"
                  variant="ghost"
                  disabled={busyKeyId !== null || renaming}
                  onPress={() => confirmRotate(key)}
                />
                <NativeButton
                  label={t('studio.media_key_revoke_short', 'Révoquer')}
                  size="sm"
                  variant="ghost"
                  loading={busyKeyId === key.id}
                  disabled={busyKeyId !== null || renaming}
                  onPress={() => confirmRevoke(key)}
                />
              </View>
            )}
          </NativeCard>
        ))
      )}
    </>
  );
}

// ─── Onglet Activité ─────────────────────────────────────────────────

const AUDIT_CATEGORIES = [
  { id: 'all', label: t('studio.audit_category_all', 'Tout') },
  { id: 'articles', label: t('studio.audit_category_articles', 'Articles') },
  { id: 'team', label: t('studio.audit_category_team', 'Équipe') },
  { id: 'settings', label: t('studio.audit_category_settings', 'Réglages') },
  { id: 'invitations', label: t('studio.audit_category_invitations', 'Invitations') },
  { id: 'api', label: t('studio.audit_category_api', 'Clés API') },
] as const;

function ActivityTab({ mediaId, canViewAudit }: { mediaId: string; canViewAudit: boolean }) {
  const [category, setCategory] = useState<string>('all');
  const [queryText, setQueryText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryText.trim()), 350);
    return () => clearTimeout(timer);
  }, [queryText]);

  const auditQuery = useInfiniteQuery({
    queryKey: ['studio', 'media-admin', 'audit', mediaId, category, debouncedQuery],
    enabled: canViewAudit,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const res = await apiClient.getMediaAuditLog(mediaId, {
        limit: 30,
        offset: pageParam,
        category: category === 'all' ? undefined : category,
        q: debouncedQuery || undefined,
      });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    getNextPageParam: (lastPage) => {
      const loaded = lastPage.offset + lastPage.entries.length;
      return lastPage.entries.length > 0 && loaded < lastPage.total ? loaded : undefined;
    },
  });

  if (!canViewAudit) {
    return (
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeEmptyState
          compact
          title={t('studio.media_audit_restricted_title', 'Accès réservé')}
          message={t(
            'studio.media_audit_restricted_message',
            'Le journal d’activité est réservé aux rôles qui administrent le média ou éditent ses contenus.'
          )}
        />
      </NativeCard>
    );
  }

  const entries = auditQuery.data?.pages.flatMap((page) => page.entries) ?? [];
  const lastPage = auditQuery.data?.pages[auditQuery.data.pages.length - 1];
  const total = lastPage?.total ?? entries.length;
  const hasFilters = category !== 'all' || debouncedQuery.length > 0;

  return (
    <>
      <NativeCard variant="outlined" padding="md" style={styles.card}>
        <NativeText variant="heading">
          {t('studio.media_audit_title', 'Journal d’activité')}
        </NativeText>
        <NativeSearchPill
          value={queryText}
          onChangeText={setQueryText}
          placeholder={t('studio.media_audit_search', 'Rechercher une action, un acteur…')}
          accessibilityLabel={t('studio.media_audit_search', 'Rechercher une action, un acteur…')}
          clearAccessibilityLabel={t('studio.media_audit_search_clear', 'Effacer la recherche')}
          cancelLabel={t('common.cancel', 'Annuler')}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.rowChips}>
            {AUDIT_CATEGORIES.map((item) => (
              <NativeFilterChip
                key={item.id}
                label={item.label}
                selected={category === item.id}
                tone="monochrome"
                onPress={() => {
                  playHaptic('Selection');
                  setCategory(item.id);
                }}
              />
            ))}
          </View>
        </ScrollView>
      </NativeCard>

      {auditQuery.isPending ? (
        <NativeLoadingState label={t('studio.media_audit_loading', 'Chargement du journal…')} />
      ) : auditQuery.isError ? (
        <NativeErrorState
          message={
            auditQuery.error instanceof Error
              ? auditQuery.error.message
              : t('studio.media_audit_error', 'Impossible de charger le journal d’activité.')
          }
          onRetry={() => void auditQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : entries.length === 0 ? (
        <NativeEmptyState
          title={
            hasFilters
              ? t('studio.media_audit_empty_filtered_title', 'Aucun résultat')
              : t('studio.media_audit_empty_title', 'Aucune activité')
          }
          message={
            hasFilters
              ? t(
                  'studio.media_audit_empty_filtered',
                  'Aucune activité ne correspond à ces filtres.'
                )
              : t('studio.media_audit_empty', 'Aucune activité enregistrée pour ce média.')
          }
        />
      ) : (
        <NativeCard variant="outlined" padding="none" style={styles.listCard}>
          {entries.map((entry, index) => {
            const actorName =
              entry.actor?.name ||
              entry.actor?.username ||
              t('studio.media_audit_deleted_member', 'Membre supprimé');
            const description = describeAuditEntry(entry);
            return (
              <View key={entry.id}>
                {index > 0 ? <NativeListSeparator /> : null}
                <View style={styles.auditRow}>
                  <NativeText variant="footnote">
                    <NativeText variant="footnoteStrong">{actorName}</NativeText>{' '}
                    {description.summary}
                  </NativeText>
                  {description.detail ? (
                    <NativeText variant="caption" tone="secondary">
                      {description.detail}
                    </NativeText>
                  ) : null}
                  <NativeText variant="caption" tone="tertiary">
                    {formatMediaDateTime(entry.createdAt)}
                  </NativeText>
                </View>
              </View>
            );
          })}
          <NativeListSeparator />
          <View style={styles.auditFooter}>
            <NativeText variant="caption" tone="secondary">
              {t('studio.media_audit_count', '{shown} / {total} entrées', {
                shown: String(entries.length),
                total: String(total),
              })}
            </NativeText>
            {auditQuery.hasNextPage ? (
              <NativeButton
                label={t('studio.media_audit_load_more', 'Charger plus')}
                size="sm"
                variant="ghost"
                loading={auditQuery.isFetchingNextPage}
                disabled={auditQuery.isFetchingNextPage}
                onPress={() => void auditQuery.fetchNextPage()}
              />
            ) : null}
          </View>
        </NativeCard>
      )}
    </>
  );
}

// ─── Écran principal ─────────────────────────────────────────────────

type MediaAdminTab = 'team' | 'invites' | 'api-keys' | 'activity';

export function StudioMediaAdminScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { mediaId, workspaceType, refreshWorkspaces } = useStudioWorkspace();
  const isMediaWorkspace = workspaceType === 'MEDIA' && Boolean(mediaId);
  const params = useLocalSearchParams<{ tab?: string }>();
  const requestedTab: MediaAdminTab =
    params.tab === 'invites' || params.tab === 'api-keys' || params.tab === 'activity'
      ? params.tab
      : 'team';
  const [tab, setTab] = useState<MediaAdminTab>(requestedTab);

  useEffect(() => {
    if (
      params.tab === 'team' ||
      params.tab === 'invites' ||
      params.tab === 'api-keys' ||
      params.tab === 'activity'
    ) {
      setTab(params.tab);
    }
  }, [params.tab]);
  const [refreshing, setRefreshing] = useState(false);

  const mediaQuery = useQuery({
    queryKey: ['studio', 'media-admin', 'detail', mediaId],
    enabled: isMediaWorkspace && Boolean(mediaId),
    queryFn: async () => {
      const res = await apiClient.getMedia(mediaId as string);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const myUserId = session?.user?.id ?? null;
  const detailResponse: StudioMediaDetailResponse | undefined = mediaQuery.data;
  const detail = detailResponse?.media;
  const myRole =
    detailResponse?.myRole ?? detail?.members.find((m) => m.user.id === myUserId)?.role ?? '';
  const canManageApiKeys = Boolean(detailResponse?.canManageApiKeys);
  const canViewAudit = Boolean(detailResponse?.canViewAudit);
  const ownMember = detail?.members.find((member) => member.user.id === myUserId);
  const ownPermissions = ownMember
    ? effectivePermissions(ownMember)
    : (ROLE_DEFAULT_PERMS[myRole] ?? []);
  const canManageMembers =
    Boolean(detail) &&
    (myRole === 'owner' ||
      (ownMember?.status === 'active' && ownPermissions.includes('media:manage_members')));

  const availableTabs = useMemo<{ key: MediaAdminTab; label: string }[]>(() => {
    const tabs: { key: MediaAdminTab; label: string }[] = [
      { key: 'team', label: t('studio.media_tab_team', 'Équipe') },
      { key: 'invites', label: t('studio.media_tab_invites', 'Invitations') },
    ];
    if (canManageApiKeys) {
      tabs.push({ key: 'api-keys', label: t('studio.media_tab_api_keys', 'Clés API') });
    }
    if (canViewAudit) {
      tabs.push({ key: 'activity', label: t('studio.media_tab_activity', 'Activité') });
    }
    return tabs;
  }, [canManageApiKeys, canViewAudit]);

  const activeTab = availableTabs.some((item) => item.key === tab) ? tab : 'team';

  async function refreshAll() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin'] }),
        refreshWorkspaces(),
      ]);
      playHaptic('Light');
    } finally {
      setRefreshing(false);
    }
  }

  async function onChanged() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'detail', mediaId] }),
      queryClient.invalidateQueries({ queryKey: ['studio', 'media-admin', 'audit', mediaId] }),
    ]);
  }

  return (
    <StudioShell>
      <PendingInvitesCard
        workspaceType={workspaceType}
        mediaId={mediaId}
        onRefreshWorkspaces={refreshWorkspaces}
      />

      {!isMediaWorkspace || !mediaId ? (
        <NativeCard variant="outlined" padding="md" style={styles.card}>
          <NativeEmptyState
            title={t('studio.media_admin_personal_title', 'Sélectionnez un média')}
            message={t(
              'studio.media_admin_personal_message',
              'L’équipe, les invitations, les clés API et le journal d’activité concernent un média. Choisissez un espace média dans le studio ou créez-en un.'
            )}
            action={{
              label: t('studio.shortcut_media_create', 'Créer un média'),
              onPress: () => router.push('/studio/media-create' as Href),
              variant: 'secondary',
            }}
          />
          <NativeButton
            label={t('studio.media_admin_back', 'Retour au studio')}
            variant="ghost"
            onPress={() => router.push('/studio' as Href)}
            fullWidth
          />
        </NativeCard>
      ) : mediaQuery.isPending ? (
        <NativeLoadingState label={t('studio.media_admin_loading', 'Chargement du média…')} />
      ) : mediaQuery.isError || !detail || !detailResponse ? (
        <NativeErrorState
          message={
            mediaQuery.error instanceof Error
              ? mediaQuery.error.message
              : t('studio.media_admin_error', 'Impossible de charger ce média.')
          }
          onRetry={() => void mediaQuery.refetch()}
          retryLabel={t('studio.retry', 'Réessayer')}
        />
      ) : (
        <>
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
            ]}
          >
            <View style={styles.memberHeader}>
              <View style={styles.flex}>
                <NativeText variant="heading">{detail.publisher.name}</NativeText>
                <NativeText variant="footnote" tone="secondary">
                  {t(
                    'studio.media_admin_summary',
                    'Votre rôle : {role} · {members} membre(s) · {articles} article(s)',
                    {
                      role: roleLabel(myRole),
                      members: String(detail.members.length),
                      articles: String(detail.publisher._count?.articles ?? 0),
                    }
                  )}
                </NativeText>
              </View>
            </View>
            <View style={styles.rowWrap}>
              <NativeButton
                label={t('studio.media_admin_refresh', 'Actualiser')}
                size="sm"
                variant="outline"
                loading={refreshing}
                disabled={refreshing}
                onPress={() => void refreshAll()}
              />
              <NativeButton
                label={t('studio.media_admin_settings', 'Réglages du média')}
                size="sm"
                variant="ghost"
                onPress={() => router.push('/studio/settings' as Href)}
              />
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist">
            <View style={styles.rowChips}>
              {availableTabs.map((item) => (
                <NativeFilterChip
                  key={item.key}
                  label={item.label}
                  selected={activeTab === item.key}
                  tone="monochrome"
                  onPress={() => {
                    playHaptic('Selection');
                    setTab(item.key);
                  }}
                />
              ))}
            </View>
          </ScrollView>

          {activeTab === 'team' ? (
            <TeamTab
              mediaId={detail.id}
              detail={detail}
              canManageMembers={canManageMembers}
              myUserId={myUserId}
              onChanged={onChanged}
            />
          ) : null}
          {activeTab === 'invites' ? (
            <InvitesTab
              mediaId={detail.id}
              detail={detail}
              canManageMembers={canManageMembers}
              onChanged={onChanged}
            />
          ) : null}
          {activeTab === 'api-keys' ? (
            <ApiKeysTab
              mediaId={detail.id}
              canManageApiKeys={canManageApiKeys}
              onChanged={onChanged}
            />
          ) : null}
          {activeTab === 'activity' ? (
            <ActivityTab mediaId={detail.id} canViewAudit={canViewAudit} />
          ) : null}
        </>
      )}
    </StudioShell>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingTop: 115,
    paddingBottom: 64,
    gap: Spacing.md,
  },
  flex: { flex: 1, minWidth: 0 },
  card: { gap: Spacing.sm },
  subheading: { marginTop: Spacing.sm },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  memberHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  inlineBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
  },
  pendingMemberRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
  },
  pendingActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
  },
  renamePanel: {
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
  },
  summaryCard: {
    borderRadius: NATIVE_RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: Spacing.sm,
  },
  rowChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  permPanel: {
    gap: Spacing.xs,
    paddingTop: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  roleGuideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
  },
  secretBox: {
    padding: Spacing.sm,
    borderRadius: NATIVE_RADII.sm,
  },
  secretText: {
    fontFamily: 'monospace',
  },
  auditRow: {
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  auditFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  listCard: { overflow: 'hidden' },
});
