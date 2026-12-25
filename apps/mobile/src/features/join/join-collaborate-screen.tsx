// =====================================================================
// 🤝 JoinCollaborateScreen — Deep link `/join/collaborate?token=...`
// =====================================================================
// Aperçu via `getCollaborationLinkPreview(token)` (article, auteur /
// publication, rôle proposé `NativeRoleBadge`), acceptation via
// `joinCollaborationLink(token)`, gestion des erreurs, expirations et
// de l'état non connecté (`/login`).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import {
  AlertCircle,
  Check,
  Clock,
  FileText,
  LogIn,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  collaborationRoleLabel,
  formatInviteExpiry,
  formatInviteUsage,
  mapCollaborationRoleBadge,
  resolveInviteErrorMessage,
} from './join-helpers';
import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NATIVE_RADII,
  NativeAvatar,
  NativeButton,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeLoadingState,
  NativeRoleBadge,
  NativeScreen,
  NativeText,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/features/auth/auth-provider';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

export interface JoinCollaborateScreenProps {
  token?: string;
}

export function JoinCollaborateScreen({ token }: JoinCollaborateScreenProps) {
  const { palette } = useNativeTheme();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const hasToken = Boolean(token);

  const previewQuery = useQuery({
    queryKey: ['join', 'collaborate', 'link', token],
    enabled: Boolean(session) && hasToken,
    retry: false,
    queryFn: async () => {
      if (!token) throw new Error('token manquant');
      const res = await apiClient.getCollaborationLinkPreview(token);
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
  });

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)' as Href);
  };

  const handleDecline = () => {
    playHaptic('Light');
    Toast.show(t('join.collab_declined', 'Invitation de collaboration ignorée.'), 'info');
    handleBack();
  };

  const handleJoin = async () => {
    if (!token || submitting) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.joinCollaborationLink(token);
      if (!res.ok) {
        setActionError(
          resolveInviteErrorMessage(
            res.error,
            t('join.collab_join_error', 'Impossible de rejoindre cette collaboration.')
          )
        );
        playHaptic('Error');
        return;
      }
      playHaptic('Success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['studio', 'collaborations'] }),
        queryClient.invalidateQueries({ queryKey: ['studio', 'articles'] }),
      ]);
      Toast.show(t('join.collab_joined', 'Vous collaborez désormais sur cet article.'), 'success');
      if (res.data.articleId) {
        router.replace(`/studio/articles/${res.data.articleId}` as Href);
        return;
      }
      router.replace('/studio/articles' as Href);
    } catch (err) {
      setActionError(
        resolveInviteErrorMessage(
          err instanceof Error ? err.message : undefined,
          t('join.collab_join_error', 'Impossible de rejoindre cette collaboration.')
        )
      );
      playHaptic('Error');
    } finally {
      setSubmitting(false);
    }
  };

  const renderContent = () => {
    if (!hasToken) {
      return (
        <NativeErrorState
          message={t(
            'join.invalid_link',
            'Ce lien d’invitation est incomplet ou invalide. Vérifiez l’adresse reçue.'
          )}
          onRetry={handleBack}
          retryLabel={t('common.back', 'Retour')}
        />
      );
    }

    if (!session) {
      return (
        <NativeEmptyState
          icon={<LogIn size={26} color={palette.primary} strokeWidth={1.9} />}
          title={t('join.auth_required_title', 'Connexion requise')}
          message={t(
            'join.collab_auth_required_message',
            'Connectez-vous à votre compte Qoe pour consulter l’article et rejoindre cette collaboration.'
          )}
          action={{
            label: t('join.sign_in', 'Se connecter'),
            onPress: () => {
              playHaptic('Light');
              router.push('/login' as Href);
            },
            variant: 'primary',
          }}
        />
      );
    }

    if (previewQuery.isPending) {
      return <NativeLoadingState label={t('join.loading', 'Vérification du lien…')} />;
    }

    if (previewQuery.isError || !previewQuery.data) {
      return (
        <NativeErrorState
          message={resolveInviteErrorMessage(
            previewQuery.error instanceof Error ? previewQuery.error.message : undefined,
            t('join.error_not_found', 'Ce lien d’invitation est introuvable ou invalide.')
          )}
          onRetry={() => void previewQuery.refetch()}
          retryLabel={t('common.retry', 'Réessayer')}
        />
      );
    }

    const preview = previewQuery.data;
    const roleBadge = mapCollaborationRoleBadge(preview.role);
    const roleLabel = collaborationRoleLabel(preview.role);
    const expiryLabel = formatInviteExpiry(preview.expiresAt);
    const authorName =
      preview.author?.name ||
      preview.author?.username ||
      t('join.collab_author_fallback', 'Auteur Qoe');

    return (
      <View style={styles.stack}>
        <View
          style={[
            styles.card,
            { backgroundColor: palette.creatorSurface, borderColor: palette.creatorBorder },
          ]}
        >
          <View style={[styles.articlePill, { backgroundColor: palette.primarySoft }]}>
            <FileText size={15} color={palette.primary} strokeWidth={2} />
            <NativeText variant="caption" color={palette.primary}>
              {t('join.collab_article_label', 'Article collaboratif')}
            </NativeText>
          </View>

          <NativeText variant="title" numberOfLines={3}>
            {preview.title || t('studio.article_untitled', 'Sans titre')}
          </NativeText>

          <View style={styles.authorRow}>
            <NativeAvatar
              user={{
                id: preview.author?.id,
                name: authorName,
                username: preview.author?.username ?? null,
                logoUrl: preview.author?.logoUrl ?? null,
                type: 'PERSONAL',
              }}
              size="sm"
            />
            <View style={styles.authorInfo}>
              <NativeText variant="footnoteStrong" numberOfLines={1}>
                {authorName}
              </NativeText>
              {preview.author?.username ? (
                <NativeText variant="caption" tone="secondary" numberOfLines={1}>
                  @{preview.author.username}
                </NativeText>
              ) : null}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: palette.creatorBorder }]} />

          <View style={styles.metaRow}>
            <NativeText variant="caption" tone="secondary">
              {t('join.proposed_role', 'Rôle proposé')}
            </NativeText>
            <NativeRoleBadge role={roleBadge} label={roleLabel} />
          </View>

          <View style={styles.metaRow}>
            <View style={styles.inlineMeta}>
              <Users size={14} color={palette.textTertiary} strokeWidth={1.9} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatInviteUsage(preview.usedCount, preview.maxUses)}
              </NativeText>
            </View>
            {expiryLabel ? (
              <View style={styles.inlineMeta}>
                <Clock size={14} color={palette.textTertiary} strokeWidth={1.9} />
                <NativeText variant="caption" tone="secondary" tabularNums numberOfLines={1}>
                  {expiryLabel}
                </NativeText>
              </View>
            ) : null}
          </View>

          {!preview.isValid ? (
            <NativeInlineMessage
              tone="danger"
              message={
                preview.statusText ||
                t('join.error_expired', 'Ce lien d’invitation n’est plus valide.')
              }
            />
          ) : null}
        </View>

        {actionError ? <NativeInlineMessage tone="danger" message={actionError} /> : null}

        <View style={styles.actions}>
          <NativeButton
            label={t('join.collab_accept', 'Rejoindre la collaboration')}
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            disabled={!preview.isValid || submitting}
            icon={<Check size={18} color={palette.onPrimary} strokeWidth={2.2} />}
            onPress={() => void handleJoin()}
          />
          <NativeButton
            label={t('join.decline', 'Refuser')}
            variant="secondary"
            size="lg"
            fullWidth
            disabled={submitting}
            icon={<X size={18} color={palette.text} strokeWidth={2} />}
            onPress={handleDecline}
          />
        </View>

        <View style={styles.trustRow}>
          {preview.isValid ? (
            <ShieldCheck size={14} color={palette.textTertiary} strokeWidth={1.9} />
          ) : (
            <AlertCircle size={14} color={palette.destructive} strokeWidth={1.9} />
          )}
          <NativeText variant="caption" tone="tertiary">
            {t(
              'join.collab_trust_note',
              'En rejoignant, vous accéderez directement au brouillon dans l’éditeur mobile.'
            )}
          </NativeText>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        style={{ backgroundColor: palette.background }}
        contentContainerStyle={styles.content}
      >
        {renderContent()}
      </NativeScreen>
      <CustomSubHeader title={t('join.collab_title', 'Collaboration')} onBackPress={handleBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingTop: 108,
    paddingBottom: 48,
    gap: Spacing.md,
  },
  stack: {
    gap: Spacing.md,
  },
  card: {
    padding: 20,
    gap: 14,
    borderRadius: NATIVE_RADII.xl,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  articlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: NATIVE_RADII.pill,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  authorInfo: {
    flex: 1,
    gap: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actions: {
    gap: 10,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
});
